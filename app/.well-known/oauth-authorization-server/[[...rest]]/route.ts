import { NextResponse } from "next/server";
import { authorizationServerMetadata } from "@/lib/mcp/oauth";

export const dynamic = "force-dynamic";

/** RFC 8414: Metadaten des Autorisierungsservers für den MCP-Zugang */
export function GET() {
  return NextResponse.json(authorizationServerMetadata(), { headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=3600" } });
}
