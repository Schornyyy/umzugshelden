import { NextResponse } from "next/server";
import { getAdminAuth } from "@/lib/firebaseAdmin";
import { checkClient, createCode, isMcpAdmin, OAuthError } from "@/lib/mcp/oauth";

export const dynamic = "force-dynamic";

/**
 * Freigabe von der Seite /mcp/authorize: Firebase-Anmeldung (ID-Token) + Admin-Prüfung → Code → Rücksprung-URL.
 * GET: Client-Name für die Anzeige (ohne Anmeldung).
 */
export async function GET(req: Request) {
  const u = new URL(req.url);
  try {
    const c = await checkClient(u.searchParams.get("client_id") ?? "", u.searchParams.get("redirect_uri") ?? "");
    return NextResponse.json({ name: c.name });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Ungültige Anfrage" }, { status: 400 });
  }
}

export async function POST(req: Request) {
  try {
    const b = (await req.json().catch(() => ({}))) as Record<string, string>;
    const decoded = await getAdminAuth().verifyIdToken(String(b.idToken ?? "")).catch(() => null);
    const email = decoded?.email?.trim() ?? "";
    if (!email) throw new OAuthError("access_denied", "Bitte anmelden", 401);
    if (!(await isMcpAdmin(email))) throw new OAuthError("access_denied", "Für den Claude-Zugang muss Ihre E-Mail in ADMIN_EMAILS stehen", 403);
    if (b.response_type !== "code") throw new OAuthError("unsupported_response_type", "Nur response_type=code");
    if (b.code_challenge_method !== "S256" || !/^[A-Za-z0-9_-]{43,128}$/.test(b.code_challenge ?? "")) throw new OAuthError("invalid_request", "PKCE (S256) erforderlich");
    await checkClient(b.client_id ?? "", b.redirect_uri ?? "");
    const code = createCode({ clientId: b.client_id, redirectUri: b.redirect_uri, codeChallenge: b.code_challenge, email, scope: "mcp" });
    const back = new URL(b.redirect_uri);
    back.searchParams.set("code", code);
    if (b.state) back.searchParams.set("state", b.state);
    return NextResponse.json({ redirect: back.toString() });
  } catch (e) {
    const status = e instanceof OAuthError ? e.status : 403;
    return NextResponse.json({ error: e instanceof Error ? e.message : "Freigabe fehlgeschlagen" }, { status });
  }
}
