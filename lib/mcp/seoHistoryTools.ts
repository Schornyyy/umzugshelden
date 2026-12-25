/** MCP-Werkzeuge zum SEO-Verlauf: Veränderungen, Seitenhistorie, Ereignisse, Versionen, Keyword-Recherche. */
import { normalizePagePath } from "@/lib/contentPages";
import type { ToolDefinition } from "@/lib/mcp/tools";

type Json = Record<string, unknown>;

const str = (description: string) => ({ type: "string", description });
const num = (description: string) => ({ type: "number", description });
const bool = (description: string) => ({ type: "boolean", description });
const obj = (properties: Json, required: string[] = []) => ({ type: "object", properties, required, additionalProperties: false });
const READ = { readOnlyHint: true, openWorldHint: false };

const owner = () => {
  const id = process.env.NEXT_PUBLIC_OWNERID?.trim();
  if (!id) throw new Error("NEXT_PUBLIC_OWNERID ist nicht konfiguriert.");
  return id;
};
const clamp = (value: unknown, fallback: number, max: number) => Math.max(1, Math.min(max, Math.round(Number(value) || fallback)));

export function seoHistoryTools(audit: (context: Parameters<ToolDefinition["run"]>[1], tool: string, path: string, before: unknown, change: unknown) => Promise<string>): ToolDefinition[] {
  return [
    {
      name: "seo_changes",
      title: "SEO-Verlauf: Veränderungen",
      description: "Platz, Klicks, Impressionen und Klickrate (Search Console) im Vergleich zum gleich langen Zeitraum davor – für die ganze Website oder eine Seite, dazu die Gewinner und Verlierer.",
      inputSchema: obj({ path: str("Seite, z. B. /stadt/olpe (ohne: ganze Website)"), days: num("Länge des Zeitraums in Tagen (Standard 28, höchstens 180)") }),
      annotations: READ,
      run: async (args) => {
        const [{ compareSeries, windowOfDays }, { lastFullDay }, { loadArchive }] = await Promise.all([import("@/lib/seoChange"), import("@/lib/seoGscData"), import("@/lib/seoGscArchive")]);
        const window = windowOfDays(clamp(args.days, 28, 180), lastFullDay());
        const archive = await loadArchive(owner(), window.previousFrom, window.to);
        const path = args.path ? normalizePagePath(String(args.path)) : null;
        if (path) {
          const page = archive.get(path);
          return {
            path,
            ...compareSeries(page?.days, window),
            queries: [...(page?.queries ?? [])].map(([query, series]) => ({ query, ...compareSeries(series, window) })).sort((left, right) => right.current.impressions - left.current.impressions).slice(0, 30).map(({ query, verdict, current, previous }) => ({ query, verdict, current, previous })),
          };
        }
        const pages = [...archive].filter(([entry]) => entry !== "*").map(([entry, data]) => ({ path: entry, ...compareSeries(data.days, window) }));
        const movers = (verdicts: string[]) => pages.filter((page) => verdicts.includes(page.verdict)).sort((left, right) => right.current.impressions + right.previous.impressions - left.current.impressions - left.previous.impressions).slice(0, 25).map(({ path: entry, verdict, current, previous }) => ({ path: entry, verdict, current, previous }));
        return { site: compareSeries(archive.get("*")?.days, window), winners: movers(["gestiegen", "neu"]), losers: movers(["gefallen", "verschwunden"]) };
      },
    },
    {
      name: "seo_page_history",
      title: "SEO-Verlauf: Seite",
      description: "Alles zu einer Seite: Ursachen, nächste Aufgabe, Suchanfragen, Ereignisse und gespeicherte Versionen (mit versionId zum Wiederherstellen).",
      inputSchema: obj({ path: str("Seite, z. B. /stadt/siegen/entruempelung") }, ["path"]),
      annotations: READ,
      run: async (args) => {
        const view = await (await import("@/lib/seoHistoryView")).getPageHistory(owner(), String(args.path));
        return {
          path: view.path,
          keyword: view.keyword,
          analysis: view.analysis,
          events: view.events.slice(0, 40).map(({ at, type, title, detail, versionId }) => ({ date: new Date(at).toISOString().slice(0, 10), type, title, detail, versionId })),
          versions: view.versions.slice(0, 30).map(({ id, at, trigger, actor, reason, summary, restorable }) => ({ versionId: id, at: new Date(at).toISOString(), trigger, actor, reason, summary: summary.text, restorable })),
        };
      },
    },
    {
      name: "seo_events",
      title: "SEO-Verlauf: Ereignisse",
      description: "Was passiert ist: eigene Änderungen, Deploys, Google-Index, Top 5, Google-Updates, Nachfrage.",
      inputSchema: obj({ days: num("so viele Tage zurück (Standard 14)"), path: str("nur diese Seite"), type: str("nur diese Art, z. B. serp, index-status, google-update, aenderung"), limit: num("höchstens (Standard 100)") }),
      annotations: READ,
      run: async (args) => {
        const events = await import("@/lib/seoEvents");
        const since = Date.now() - clamp(args.days, 14, 730) * 86_400_000;
        const list = args.path ? await events.listPageEvents(owner(), normalizePagePath(String(args.path)), since) : await events.listRecentEvents(owner(), since);
        const filtered = list.filter((event) => !args.type || event.type === args.type);
        return {
          total: filtered.length,
          events: filtered.slice(0, clamp(args.limit, 100, 500)).map(({ at, type, title, detail, source, paths, versionId }) => ({ date: new Date(at).toISOString().slice(0, 10), type, title, detail, source, paths: paths.slice(0, 5), pageCount: paths.length, versionId })),
        };
      },
    },
    {
      name: "seo_restore_version",
      title: "SEO-Verlauf: Version wiederherstellen",
      description: "Stellt den Stand VOR einer Änderung wieder her (versionId aus seo_page_history). Wirkt sofort live, legt selbst eine neue Version an und wird protokolliert.",
      inputSchema: obj({ versionId: str("ID der Version") }, ["versionId"]),
      annotations: { destructiveHint: true, idempotentHint: false, openWorldHint: false },
      run: async (args, context) => {
        const result = await (await import("@/lib/seoHistoryView")).restorePageVersion(owner(), String(args.versionId), `Claude (MCP) für ${context.email}`);
        const auditId = await audit(context, "seo_restore_version", result.documentPath, null, { versionId: args.versionId, newVersionId: result.newVersionId });
        return { ok: true, path: result.path, newVersionId: result.newVersionId, auditId };
      },
    },
    {
      name: "seo_keyword_research",
      title: "SEO: Keyword-Recherche (kostet Geld)",
      description: "Suchvolumen für eine Seite oder ein Thema abfragen (DataForSEO, kostenpflichtig). Ohne confirm nur Vorschau mit Kosten. maxCostUsd begrenzt die Kosten; das Monatsbudget gilt immer.",
      inputSchema: obj({ path: str("Seite, z. B. /stadt/olpe/entruempelung"), topic: str("oder ein Thema, z. B. Haushaltsauflösung"), confirm: bool("true = wirklich abfragen"), maxCostUsd: num("Kostengrenze in US-Dollar (bei confirm Pflicht)"), withIdeas: bool("zusätzlich neue Vorschläge (doppelte Kosten)") }),
      annotations: { destructiveHint: false, idempotentHint: false, openWorldHint: true },
      run: async (args) => {
        const keywords = await import("@/lib/seoPageKeywords");
        let pageId: string | undefined;
        if (args.path) {
          const pages = await (await import("@/lib/seoCenterPages")).listSeoPages(owner());
          pageId = pages.find((page) => normalizePagePath(page.path) === normalizePagePath(String(args.path)))?.id;
          if (!pageId) throw new Error("Seite nicht gefunden.");
        }
        const input = { pageId, topic: args.topic ? String(args.topic) : undefined, withIdeas: args.withIdeas === true };
        if (args.confirm !== true) return { preview: await keywords.previewKeywordResearch(owner(), input) };
        if (typeof args.maxCostUsd !== "number") throw new Error("Bitte maxCostUsd angeben.");
        const run = await keywords.runKeywordResearch(owner(), { ...input, maxCostUsd: args.maxCostUsd });
        const result = await keywords.readPageKeywords(owner(), input);
        return { ...run, rows: result.rows.slice(0, 30).map((row) => ({ ...row, monthly: undefined })), gaps: result.gaps.slice(0, 20), doubles: result.doubles.slice(0, 20) };
      },
    },
  ];
}
