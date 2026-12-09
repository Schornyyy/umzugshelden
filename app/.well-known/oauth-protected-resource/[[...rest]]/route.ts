import { NextResponse } from "next/server";
import { protectedResourceMetadata } from "@/lib/mcp/oauth";

export const dynamic = "force-dynamic";

/** RFC 9728: Metadaten der geschützten Ressource (MCP-Server), auch unter …/api/mcp */
export function GET() {
  return NextResponse.json(protectedResourceMetadata(), { headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=3600" } });
}
