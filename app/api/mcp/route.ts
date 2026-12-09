/**
 * MCP-Server (Streamable HTTP, zustandslos, JSON-Antworten) für Claude – „Benutzerdefinierter Connector“ in claude.ai.
 * URL: {Basis}/api/mcp · Zugang nur per OAuth (lib/mcp/oauth.ts) für Admins. Werkzeuge: lib/mcp/tools.ts.
 */
import { NextResponse } from "next/server";
import { baseUrl, protectedResourceMetadata, verifyAccess } from "@/lib/mcp/oauth";
import { TOOLS, ToolError, type ToolContext } from "@/lib/mcp/tools";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const SUPPORTED = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const MAX_TEXT = 400_000;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, GET, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, Mcp-Session-Id, Mcp-Protocol-Version",
  "Access-Control-Expose-Headers": "WWW-Authenticate, Mcp-Session-Id",
};

type Rpc = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };

const unauthorized = () =>
  NextResponse.json(
    { jsonrpc: "2.0", id: null, error: { code: -32001, message: "Anmeldung erforderlich" } },
    { status: 401, headers: { ...CORS, "WWW-Authenticate": `Bearer resource_metadata="${baseUrl()}/.well-known/oauth-protected-resource", resource="${protectedResourceMetadata().resource}"` } }
  );

const ok = (id: Rpc["id"], result: unknown) => ({ jsonrpc: "2.0", id: id ?? null, result });
const err = (id: Rpc["id"], code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

function text(v: unknown): string {
  const s = typeof v === "string" ? v : JSON.stringify(v, null, 1);
  return s.length > MAX_TEXT ? `${s.slice(0, MAX_TEXT)}\n…[gekürzt – bitte mit limit/offset oder Filtern eingrenzen]` : s;
}

async function handle(m: Rpc, ctx: ToolContext) {
  switch (m.method) {
    case "initialize": {
      const asked = String(m.params?.protocolVersion ?? "");
      return ok(m.id, {
        protocolVersion: SUPPORTED.includes(asked) ? asked : SUPPORTED[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "umzugshelden", title: "Umzugshelden", version: "1.0.0" },
        instructions:
          "Daten von Umzugshelden (Umzug, Entrümpelung, Anstricharbeiten im Sauerland/Siegerland): Seiten, Ratgeber, Anfragen, SEO-Center, Search Console, SEO-Autopilot. Für Datenmodell und Abläufe zuerst platform_docs lesen. Schreibende Werkzeuge ändern Live-Daten: vorher den aktuellen Stand lesen, Änderungen knapp halten; Firestore-Änderungen sind mit undo_change umkehrbar (list_changes). Nach Änderungen an öffentlichen Seiten revalidate_pages aufrufen.",
      });
    }
    case "ping":
      return ok(m.id, {});
    case "tools/list":
      return ok(m.id, { tools: TOOLS.map(({ name, title, description, inputSchema, annotations }) => ({ name, title, description, inputSchema, annotations: { title, ...annotations } })) });
    case "tools/call": {
      const name = String(m.params?.name ?? "");
      const tool = TOOLS.find((t) => t.name === name);
      if (!tool) return err(m.id, -32602, `Unbekanntes Werkzeug: ${name}`);
      try {
        const out = await tool.run((m.params?.arguments as Record<string, unknown>) ?? {}, ctx);
        return ok(m.id, { content: [{ type: "text", text: text(out) }], isError: false });
      } catch (e) {
        const msg = e instanceof ToolError ? e.message : `Fehler: ${(e as Error)?.message ?? String(e)}`;
        if (!(e instanceof ToolError)) console.error("[mcp]", name, e);
        return ok(m.id, { content: [{ type: "text", text: msg }], isError: true });
      }
    }
    case "resources/list":
      return ok(m.id, { resources: [] });
    case "prompts/list":
      return ok(m.id, { prompts: [] });
    default:
      return err(m.id, -32601, `Methode nicht unterstützt: ${m.method}`);
  }
}

export async function POST(req: Request) {
  const ctx = await verifyAccess(req.headers.get("authorization"));
  if (!ctx) return unauthorized();

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(err(null, -32700, "Ungültiges JSON"), { status: 400, headers: CORS });
  }
  const batch = Array.isArray(body);
  const msgs = (batch ? body : [body]) as Rpc[];
  const out = [];
  for (const m of msgs) {
    if (!m || typeof m !== "object" || !m.method) {
      out.push(err(m?.id, -32600, "Ungültige Anfrage"));
      continue;
    }
    if (m.id === undefined || m.id === null) continue; // Benachrichtigung (z. B. notifications/initialized)
    out.push(await handle(m, ctx));
  }
  if (!out.length) return new Response(null, { status: 202, headers: CORS });
  return NextResponse.json(batch ? out : out[0], { headers: CORS });
}

export async function GET(req: Request) {
  if (!(await verifyAccess(req.headers.get("authorization")))) return unauthorized();
  return new Response(null, { status: 405, headers: { ...CORS, Allow: "POST" } });
}

export async function DELETE() {
  return new Response(null, { status: 405, headers: { ...CORS, Allow: "POST" } });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
