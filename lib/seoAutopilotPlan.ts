import type { SeoCannibalGroup, SeoContentGap, SeoImproveCandidate } from "@/types/seo/SeoAutopilot";
import type { SeoCenterPage } from "@/types/seo/SeoCenter";

/**
 * Reine Planungslogik des SEO-Autopiloten auf Basis der Search-Console-Daten
 * (Suchanfrage × Seite, 30 Tage) und der Seitenliste des SEO-Centers.
 */

export type QueryPageRow = { keys: string[]; clicks: number; impressions: number; position: number };
type PlanPage = Pick<SeoCenterPage, "id" | "path" | "keyword" | "editable" | "rank" | "inSitemap">;

const BRAND = /umzugshelden/iu;

export function pathOfUrl(url: string) {
  try {
    return decodeURI(new URL(url).pathname).replace(/\/+$/u, "") || "/";
  } catch {
    return "";
  }
}

const normalize = (value: string) =>
  value
    .toLocaleLowerCase("de-DE")
    .replace(/ä/gu, "ae")
    .replace(/ö/gu, "oe")
    .replace(/ü/gu, "ue")
    .replace(/ß/gu, "ss");
const STOP = new Set(["in", "und", "der", "die", "das", "fuer", "mit", "von", "im", "am", "zu", "ihr", "ihre", "den", "dem", "nahe", "naehe"]);
const tokens = (value: string) => new Set(normalize(value).split(/[^a-z0-9]+/u).filter((token) => token.length > 1 && !STOP.has(token)));

/** Deckt das Keyword einer Seite die Suchanfrage weitgehend ab? */
export function keywordCovers(keyword: string, query: string) {
  const keywordTokens = tokens(keyword);
  const queryTokens = tokens(query);
  if (!keywordTokens.size || !queryTokens.size) return false;
  const shared = [...queryTokens].filter((token) => [...keywordTokens].some((word) => word.startsWith(token) || token.startsWith(word))).length;
  return shared / queryTokens.size >= 0.75;
}

function groupByQuery(rows: QueryPageRow[]) {
  const groups = new Map<string, QueryPageRow[]>();
  rows.forEach((row) => groups.set(row.keys[0], [...(groups.get(row.keys[0]) ?? []), row]));
  return groups;
}

/**
 * Kannibalisierung: Für eine Suchanfrage bekommen mehrere eigene Seiten je einen
 * nennenswerten Anteil der Impressionen. Markensuchen zählen nicht.
 */
export function findCannibalization(rows: QueryPageRow[], pages: PlanPage[], options = { minImpressions: 10, minShare: 0.15, limit: 15 }): SeoCannibalGroup[] {
  const byPath = new Map(pages.map((page) => [page.path, page]));
  return [...groupByQuery(rows).entries()]
    .flatMap(([query, entries]) => {
      if (BRAND.test(query)) return [];
      const impressions = entries.reduce((sum, entry) => sum + entry.impressions, 0);
      if (impressions < options.minImpressions) return [];
      const relevant = entries
        .filter((entry) => entry.impressions >= 3 && entry.impressions / impressions >= options.minShare)
        .sort((left, right) => right.impressions - left.impressions);
      if (relevant.length < 2) return [];
      const inGroup = new Set(relevant.map((entry) => pathOfUrl(entry.keys[1])));
      // Eigentlich passende Seite, die Google (noch) nicht zeigt – z. B. /stadt/remscheid/senior-umzug
      const target = pages.find((candidate) => candidate.inSitemap && candidate.keyword && !inGroup.has(candidate.path) && keywordCovers(candidate.keyword, query));
      return [
        {
          query,
          impressions,
          ...(target ? { targetPath: target.path } : {}),
          pages: relevant.map((entry) => {
            const path = pathOfUrl(entry.keys[1]);
            return { path, pageId: byPath.get(path)?.id ?? null, impressions: entry.impressions, clicks: entry.clicks, position: Math.round(entry.position * 10) / 10 };
          }),
        },
      ];
    })
    .sort((left, right) => right.impressions - left.impressions)
    .slice(0, options.limit);
}

/**
 * Seiten, die schon gut ranken, aber besser sein könnten: Search-Console-Position
 * 4–20 mit echten Impressionen (meiste Impressionen zuerst), ergänzt um Seiten auf
 * Google-Platz 4–10 laut letzter Analyse.
 */
export function findImprovements(rows: QueryPageRow[], pages: PlanPage[], limit: number): SeoImproveCandidate[] {
  const byPath = new Map(pages.map((page) => [page.path, page]));
  const perPage = new Map<string, { impressions: number; weighted: number; queries: string[] }>();
  rows.forEach((row) => {
    if (row.position < 4 || row.position > 20 || BRAND.test(row.keys[0])) return;
    const path = pathOfUrl(row.keys[1]);
    const entry = perPage.get(path) ?? { impressions: 0, weighted: 0, queries: [] };
    entry.impressions += row.impressions;
    entry.weighted += row.position * row.impressions;
    entry.queries.push(row.keys[0]);
    perPage.set(path, entry);
  });
  const fromGsc: SeoImproveCandidate[] = [...perPage.entries()]
    .filter(([, entry]) => entry.impressions >= 10)
    .flatMap(([path, entry]) => {
      const page = byPath.get(path);
      if (!page?.editable) return [];
      const position = Math.round((entry.weighted / entry.impressions) * 10) / 10;
      return [{ pageId: page.id, path, keyword: page.keyword, position, impressions: entry.impressions, reason: `Ø Position ${position} bei ${entry.impressions} Impressionen (${entry.queries.slice(0, 3).join(", ")})` }];
    })
    .sort((left, right) => right.impressions - left.impressions);
  const fromRank: SeoImproveCandidate[] = pages
    .filter((page) => page.editable && page.inSitemap && page.rank !== null && page.rank >= 4 && page.rank <= 10)
    .sort((left, right) => (left.rank ?? 99) - (right.rank ?? 99))
    .map((page) => ({ pageId: page.id, path: page.path, keyword: page.keyword, position: page.rank, impressions: 0, reason: `Google-Platz ${page.rank} für „${page.keyword}“` }));
  const seen = new Set<string>();
  return [...fromGsc, ...fromRank].filter((candidate) => !seen.has(candidate.pageId) && seen.add(candidate.pageId)).slice(0, limit);
}

/** Suchanfragen mit Nachfrage, für die keine Seite gezielt gebaut ist (Kandidaten für neue Inhalte). */
export function findContentGaps(rows: QueryPageRow[], pages: PlanPage[], options = { minImpressions: 15, minPosition: 12, limit: 12 }): SeoContentGap[] {
  return [...groupByQuery(rows).entries()]
    .flatMap(([query, entries]) => {
      if (BRAND.test(query)) return [];
      const impressions = entries.reduce((sum, entry) => sum + entry.impressions, 0);
      const position = Math.min(...entries.map((entry) => entry.position));
      if (impressions < options.minImpressions || position <= options.minPosition) return [];
      if (pages.some((page) => page.keyword && keywordCovers(page.keyword, query))) return [];
      return [{ query, impressions, position: Math.round(position * 10) / 10 }];
    })
    .sort((left, right) => right.impressions - left.impressions)
    .slice(0, options.limit);
}
