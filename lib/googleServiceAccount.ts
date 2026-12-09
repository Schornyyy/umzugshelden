import "server-only";

import { createSign } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";

type ServiceAccount = { client_email: string; private_key: string; project_id?: string };

/** Dasselbe Service-Konto wie Firebase Admin (Reihenfolge wie in lib/firebaseAdmin.ts). */
export function loadServiceAccount(): ServiceAccount {
  const candidates = [process.env.GOOGLE_SERVICE_ACCOUNT_KEY, process.env.FIREBASE_SERVICE_ACCOUNT_KEY, process.env.GOOGLE_APPLICATION_CREDENTIALS]
    .map((value) => value?.trim())
    .filter((value): value is string => Boolean(value));
  for (const candidate of candidates) {
    try {
      const json = candidate.startsWith("{") ? candidate : existsSync(candidate) ? readFileSync(candidate, "utf8") : "";
      if (!json) continue;
      const account = JSON.parse(json) as ServiceAccount;
      if (account.client_email && account.private_key) return account;
    } catch {
      // nächste Quelle versuchen
    }
  }
  throw new Error("Kein Google-Service-Konto gefunden (FIREBASE_SERVICE_ACCOUNT_KEY oder GOOGLE_APPLICATION_CREDENTIALS).");
}

const tokenCache = new Map<string, { token: string; expiresAt: number }>();

/** OAuth-Zugriffstoken für das Service-Konto (JWT-Bearer-Flow, ohne Zusatzbibliothek). */
export async function getGoogleAccessToken(scope: string): Promise<string> {
  const cached = tokenCache.get(scope);
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token;
  const account = loadServiceAccount();
  const now = Math.floor(Date.now() / 1000);
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const unsigned = `${encode({ alg: "RS256", typ: "JWT" })}.${encode({
    iss: account.client_email,
    scope,
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  })}`;
  const signature = createSign("RSA-SHA256").update(unsigned).sign(account.private_key.replace(/\\n/gu, "\n"), "base64url");
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${signature}` }),
    cache: "no-store",
  });
  const json = (await response.json()) as { access_token?: string; expires_in?: number; error_description?: string };
  if (!response.ok || !json.access_token) throw new Error(`Google-Anmeldung fehlgeschlagen: ${json.error_description ?? response.status}`);
  tokenCache.set(scope, { token: json.access_token, expiresAt: Date.now() + (json.expires_in ?? 3600) * 1000 });
  return json.access_token;
}
