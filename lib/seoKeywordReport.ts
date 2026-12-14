import { keywordCovers, pathOfUrl } from "@/lib/seoAutopilotPlan";
import { isLocalQuery, keywordIntent } from "@/lib/seoIntent";
import type { GscRow } from "@/lib/searchConsole";
import type { SeoCenterPage, SeoKeywordRow } from "@/types/seo/SeoCenter";

type Aggregate = { clicks: number; impressions: number; weighted: number; pages: Map<string, number> };

function aggregate(rows: GscRow[]) {
  const byQuery = new Map<string, Aggregate>();
  rows.forEach((row) => {
    const [query, url] = row.keys;
    const entry = byQuery.get(query) ?? { clicks: 0, impressions: 0, weighted: 0, pages: new Map<string, number>() };
    entry.clicks += row.clicks;
    entry.impressions += row.impressions;
    entry.weighted += row.position * row.impressions;
    if (url) {
      const path = pathOfUrl(url);
      entry.pages.set(path, (entry.pages.get(path) ?? 0) + row.impressions);
    }
    byQuery.set(query, entry);
  });
  return byQuery;
}

const position = (entry: Aggregate | undefined) => (entry?.impressions ? Math.round((entry.weighted / entry.impressions) * 10) / 10 : null);

/**
 * Keyword-Übersicht aus Search-Console-Zeilen (Suchanfrage × Seite) für zwei gleich lange Zeiträume.
 * Auch verlorene Anfragen (nur im Vorzeitraum) sind enthalten.
 */
export function buildKeywordReport(current: GscRow[], previous: GscRow[], pages: Array<Pick<SeoCenterPage, "id" | "keyword" | "inSitemap">>, limit = 1_500): SeoKeywordRow[] {
  const now = aggregate(current);
  const before = aggregate(previous);
  const targets = pages.filter((page) => page.inSitemap && page.keyword);
  return [...new Set([...now.keys(), ...before.keys()])]
    .map((query): SeoKeywordRow => {
      const entry = now.get(query);
      const old = before.get(query);
      const intent = keywordIntent(query);
      const topPage = entry ? [...entry.pages.entries()].sort((left, right) => right[1] - left[1])[0]?.[0] ?? null : null;
      return {
        query,
        clicks: entry?.clicks ?? 0,
        impressions: entry?.impressions ?? 0,
        ctr: entry?.impressions ? entry.clicks / entry.impressions : 0,
        position: position(entry),
        previousClicks: old?.clicks ?? 0,
        previousImpressions: old?.impressions ?? 0,
        previousPosition: position(old),
        path: topPage,
        pageCount: entry ? [...entry.pages.values()].filter((impressions) => impressions >= 2).length : 0,
        targetPageId: targets.find((page) => keywordCovers(page.keyword, query))?.id ?? null,
        brand: intent === "brand",
        intent,
        local: isLocalQuery(query),
      };
    })
    .sort((left, right) => right.impressions - left.impressions || right.previousImpressions - left.previousImpressions)
    .slice(0, limit);
}

/** Aktuelle Version des Berichts (ältere Zwischenspeicher werden neu berechnet). */
export const KEYWORD_REPORT_VERSION = 2;

export type SeoKeywordFilter = "all" | "chances" | "winners" | "losers" | "new" | "lost" | "noPage" | "cannibal";
/** Welche Suchabsicht angezeigt wird – Standard sind Anfragen mit Kaufabsicht. */
export type SeoKeywordScope = "money" | "info" | "all";

export function inKeywordScope(row: SeoKeywordRow, scope: SeoKeywordScope) {
  return scope === "all" || row.intent === scope;
}

/** Filter der Keyword-Ansicht (auch für Kennzahlen genutzt). */
export function matchesKeywordFilter(row: SeoKeywordRow, filter: SeoKeywordFilter) {
  const money = row.intent === "money";
  const moved = row.position !== null && row.previousPosition !== null ? row.previousPosition - row.position : 0;
  switch (filter) {
    case "chances":
      // Kaufabsicht: auch Seite 2–3 und wenig Volumen zählen – jede Anfrage bringt Umsatz
      return row.position !== null && row.position >= 4 && row.position <= (money ? 30 : 20) && row.impressions >= (money ? 3 : 10);
    case "winners":
      return moved >= 1;
    case "losers":
      return moved <= -1;
    case "new":
      return row.impressions > 0 && row.previousImpressions === 0;
    case "lost":
      return row.impressions === 0 && row.previousImpressions > 0;
    case "noPage":
      // Echte Lücke: kein Ziel-Keyword deckt die Anfrage ab und keine Seite steht auf Seite 1
      return !row.brand && !row.targetPageId && row.impressions >= (money ? 3 : 5) && (row.position === null || row.position > 10) && (!money || row.local);
    case "cannibal":
      return !row.brand && row.pageCount >= 2;
    default:
      return true;
  }
}
