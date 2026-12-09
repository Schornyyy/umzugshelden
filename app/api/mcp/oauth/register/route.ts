import { NextResponse } from "next/server";
import { OAuthError, registerClient } from "@/lib/mcp/oauth";

export const dynamic = "force-dynamic";

/** RFC 7591: dynamische Client-Registrierung (nur Rücksprung-Adressen von Claude bzw. localhost) */
export async function POST(req: Request) {
  try {
    const meta = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const c = await registerClient(meta);
    return NextResponse.json(
      {
        client_id: c.clientId,
        client_id_issued_at: Math.floor(c.at / 1000),
        client_name: c.name,
        redirect_uris: c.redirectUris,
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
      },
      { status: 201, headers: { "Access-Control-Allow-Origin": "*" } }
    );
  } catch (e) {
    const err = e instanceof OAuthError ? e : new OAuthError("invalid_client_metadata", "Registrierung fehlgeschlagen");
    return NextResponse.json({ error: err.code, error_description: err.message }, { status: err.status, headers: { "Access-Control-Allow-Origin": "*" } });
  }
}

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" } });
}
