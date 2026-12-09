import { NextResponse } from "next/server";
import { exchangeCode, OAuthError, refreshTokens } from "@/lib/mcp/oauth";

export const dynamic = "force-dynamic";

const CORS = { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" };

/** Token-Endpunkt: authorization_code (mit PKCE) und refresh_token */
export async function POST(req: Request) {
  try {
    const type = req.headers.get("content-type") ?? "";
    const body: Record<string, string> = type.includes("application/json")
      ? ((await req.json().catch(() => ({}))) as Record<string, string>)
      : Object.fromEntries(new URLSearchParams(await req.text()));
    const clientId = body.client_id ?? "";
    if (body.grant_type === "authorization_code") {
      const r = await exchangeCode({ code: body.code ?? "", verifier: body.code_verifier ?? "", clientId, redirectUri: body.redirect_uri ?? "" });
      return NextResponse.json(r, { headers: CORS });
    }
    if (body.grant_type === "refresh_token") {
      const r = await refreshTokens({ refreshToken: body.refresh_token ?? "", clientId });
      return NextResponse.json(r, { headers: CORS });
    }
    throw new OAuthError("unsupported_grant_type", "Nur authorization_code und refresh_token");
  } catch (e) {
    const err = e instanceof OAuthError ? e : new OAuthError("server_error", "Token-Ausgabe fehlgeschlagen", 500);
    return NextResponse.json({ error: err.code, error_description: err.message }, { status: err.status, headers: CORS });
  }
}

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: { ...CORS, "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, Authorization" } });
}
