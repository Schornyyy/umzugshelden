import "server-only";

/**
 * OAuth 2.1 für den MCP-Server (claude.ai „Benutzerdefinierter Connector“, Claude Code, Desktop).
 *
 * Ablauf (Authorization Code + PKCE S256, öffentliche Clients):
 *   1. Claude liest /.well-known/oauth-protected-resource und /.well-known/oauth-authorization-server
 *   2. registriert sich dynamisch (POST /api/mcp/oauth/register) – nur Rücksprung-Adressen von Claude bzw. localhost
 *   3. öffnet /mcp/authorize: Admin meldet sich an und gibt frei (ADMIN_EMAILS + Rolle admin in users_umzugshelden)
 *   4. tauscht den Code gegen Zugangs- und Refresh-Token (POST /api/mcp/oauth/token)
 *
 * Codes und Tokens werden nicht gespeichert, sondern mit MCP_SECRET signiert (HMAC-SHA256) und enthalten die
 * Ressource (aud) – Tokens anderer Projekte im selben Firebase-Projekt gelten hier nicht. In Firestore steht nur,
 * welche Codes/Refresh-Tokens schon verwendet wurden. Bei jedem Aufruf wird ADMIN_EMAILS erneut geprüft.
 * Alle Zugänge widerrufen: MCP_SECRET ändern oder E-Mail aus ADMIN_EMAILS nehmen.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { getAdminDatabase } from "@/lib/firebaseAdmin";
import { generationSiteUrl } from "@/lib/generationPagePolicy";

export const MCP_CLIENT_COLLECTION = "mcp_umzugshelden_clients";
const USED_COLLECTION = "mcp_umzugshelden_used";
const USER_COLLECTION = "users_umzugshelden";

export const ACCESS_TTL = 60 * 60 * 1000;
export const REFRESH_TTL = 30 * 24 * 60 * 60 * 1000;
const CODE_TTL = 10 * 60 * 1000;

const random = (bytes = 16) => randomBytes(bytes).toString("base64url");

export const baseUrl = () => generationSiteUrl();
export const mcpResource = () => `${baseUrl()}/api/mcp`;

export function protectedResourceMetadata() {
  return { resource: mcpResource(), authorization_servers: [baseUrl()], scopes_supported: ["mcp"], bearer_methods_supported: ["header"], resource_name: "Umzugshelden" };
}

export function authorizationServerMetadata() {
  const base = baseUrl();
  return {
    issuer: base,
    authorization_endpoint: `${base}/mcp/authorize`,
    token_endpoint: `${base}/api/mcp/oauth/token`,
    registration_endpoint: `${base}/api/mcp/oauth/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    scopes_supported: ["mcp"],
  };
}

export class OAuthError extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

/* ------------------------------ Signierte Werte ------------------------------ */

function secret(): Buffer {
  const value = (process.env.MCP_SECRET || "").trim();
  if (value.length < 32) throw new OAuthError("server_error", "MCP_SECRET ist nicht gesetzt (mind. 32 Zeichen)", 500);
  return createHash("sha256").update(`umzugshelden-mcp:${value}`).digest();
}

type Payload = { typ: "code" | "access" | "refresh"; aud: string; jti: string; exp: number; email: string; clientId: string; scope: string; redirectUri?: string; challenge?: string };

function sign(payload: Omit<Payload, "aud">): string {
  const body = Buffer.from(JSON.stringify({ ...payload, aud: mcpResource() })).toString("base64url");
  return `${body}.${createHmac("sha256", secret()).update(body).digest("base64url")}`;
}

function unsign(raw: string, typ: Payload["typ"]): Payload | null {
  const [body, mac] = raw.split(".");
  if (!body || !mac) return null;
  const expected = createHmac("sha256", secret()).update(body).digest();
  const given = Buffer.from(mac, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString()) as Payload;
    return payload.typ === typ && payload.aud === mcpResource() && payload.exp > Date.now() ? payload : null;
  } catch {
    return null;
  }
}

/** Einmal-Verwendung (Codes, Refresh-Rotation): true = war frei und ist jetzt markiert. */
async function claimOnce(jti: string, exp: number): Promise<boolean> {
  const database = getAdminDatabase();
  const reference = database.collection(USED_COLLECTION).doc(jti);
  // Transaktion statt create(): create() auf ein vorhandenes Dokument kehrt im Admin-SDK teils nicht zurück
  return database.runTransaction(async (transaction) => {
    if ((await transaction.get(reference)).exists) return false;
    transaction.set(reference, { at: Date.now(), exp });
    return true;
  });
}

/* ------------------------------- Admin-Prüfung ------------------------------- */

export async function isMcpAdmin(email: string): Promise<boolean> {
  const allowed = (process.env.ADMIN_EMAILS ?? "").split(/[,;\s]+/u).map((entry) => entry.trim().toLowerCase()).filter(Boolean);
  // Ohne ADMIN_EMAILS gibt es keinen Zugang (Lesen + Schreiben aller Daten)
  if (!email || !allowed.includes(email.toLowerCase())) return false;
  const accounts = await getAdminDatabase().collection(USER_COLLECTION).where("email", "==", email).limit(5).get();
  return accounts.docs.some((account) => String(account.get("role") ?? "").toLowerCase() === "admin");
}

/* ---------------------------------- Clients ---------------------------------- */

export type McpClient = { clientId: string; name: string; redirectUris: string[]; at: number };

/** Erlaubte Rücksprung-Adressen: Claude (claude.ai / claude.com) und lokale Clients (Claude Code, Desktop). */
export function redirectAllowed(uri: string): boolean {
  try {
    const url = new URL(uri);
    if (url.protocol === "https:" && ["claude.ai", "claude.com", "www.claude.ai", "www.claude.com"].includes(url.hostname)) return true;
    return url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  } catch {
    return false;
  }
}

export async function registerClient(meta: { redirect_uris?: unknown; client_name?: unknown }): Promise<McpClient> {
  const uris = Array.isArray(meta.redirect_uris) ? meta.redirect_uris.map(String) : [];
  if (!uris.length) throw new OAuthError("invalid_redirect_uri", "redirect_uris fehlt");
  const bad = uris.find((uri) => !redirectAllowed(uri));
  if (bad) throw new OAuthError("invalid_redirect_uri", `Rücksprung-Adresse nicht erlaubt: ${bad}`);
  const client: McpClient = { clientId: `mcp_${random(16)}`, name: String(meta.client_name ?? "MCP-Client").slice(0, 100), redirectUris: uris.slice(0, 10), at: Date.now() };
  await getAdminDatabase().collection(MCP_CLIENT_COLLECTION).doc(client.clientId).set(client);
  return client;
}

async function getClient(clientId: string): Promise<McpClient | null> {
  if (!/^mcp_[A-Za-z0-9_-]{10,60}$/u.test(clientId)) return null;
  const snapshot = await getAdminDatabase().collection(MCP_CLIENT_COLLECTION).doc(clientId).get().catch(() => null);
  return (snapshot?.data() as McpClient | undefined) ?? null;
}

/** Client + Rücksprung-Adresse prüfen (muss registriert UND grundsätzlich erlaubt sein). */
export async function checkClient(clientId: string, redirectUri: string): Promise<McpClient> {
  const client = await getClient(clientId);
  if (!client) throw new OAuthError("invalid_client", "Unbekannter Client");
  if (!redirectAllowed(redirectUri) || !client.redirectUris.includes(redirectUri)) throw new OAuthError("invalid_request", "Rücksprung-Adresse nicht registriert");
  return client;
}

/* ------------------------------ Codes und Tokens ------------------------------ */

export function createCode(input: { clientId: string; redirectUri: string; codeChallenge: string; email: string; scope: string }): string {
  return sign({ typ: "code", jti: random(), exp: Date.now() + CODE_TTL, email: input.email, clientId: input.clientId, scope: input.scope, redirectUri: input.redirectUri, challenge: input.codeChallenge });
}

function issueTokens(email: string, clientId: string, scope: string) {
  const now = Date.now();
  return {
    access_token: sign({ typ: "access", jti: random(), exp: now + ACCESS_TTL, email, clientId, scope }),
    token_type: "Bearer",
    expires_in: Math.floor(ACCESS_TTL / 1000),
    refresh_token: sign({ typ: "refresh", jti: random(), exp: now + REFRESH_TTL, email, clientId, scope }),
    scope,
  };
}

const pkceValid = (verifier: string, challenge?: string) => Boolean(verifier && challenge && createHash("sha256").update(verifier).digest("base64url") === challenge);

export async function exchangeCode(input: { code: string; verifier: string; clientId: string; redirectUri: string }) {
  const code = unsign(input.code, "code");
  if (!code) throw new OAuthError("invalid_grant", "Code ungültig oder abgelaufen");
  if (code.clientId !== input.clientId || code.redirectUri !== input.redirectUri) throw new OAuthError("invalid_grant", "Client oder Rücksprung-Adresse passt nicht");
  if (!pkceValid(input.verifier, code.challenge)) throw new OAuthError("invalid_grant", "PKCE-Prüfung fehlgeschlagen");
  if (!(await claimOnce(`code_${code.jti}`, code.exp))) throw new OAuthError("invalid_grant", "Code wurde schon verwendet");
  if (!(await isMcpAdmin(code.email))) throw new OAuthError("access_denied", "Keine Berechtigung", 403);
  return issueTokens(code.email, code.clientId, code.scope);
}

export async function refreshTokens(input: { refreshToken: string; clientId: string }) {
  const token = unsign(input.refreshToken, "refresh");
  if (!token || (input.clientId && token.clientId !== input.clientId)) throw new OAuthError("invalid_grant", "Refresh-Token ungültig");
  if (!(await claimOnce(`refresh_${token.jti}`, token.exp))) throw new OAuthError("invalid_grant", "Refresh-Token wurde schon verwendet");
  if (!(await isMcpAdmin(token.email))) throw new OAuthError("access_denied", "Keine Berechtigung", 403);
  return issueTokens(token.email, token.clientId, token.scope);
}

/** Bearer-Token eines MCP-Aufrufs prüfen → Admin-E-Mail oder null. */
export async function verifyAccess(header: string | null): Promise<{ email: string; clientId: string } | null> {
  const raw = header?.match(/^Bearer\s+(.+)$/iu)?.[1]?.trim();
  if (!raw) return null;
  let token: Payload | null = null;
  try {
    token = unsign(raw, "access");
  } catch {
    return null;
  }
  if (!token || !(await isMcpAdmin(token.email))) return null;
  return { email: token.email, clientId: token.clientId };
}
