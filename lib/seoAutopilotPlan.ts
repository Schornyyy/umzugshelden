import type { SeoCannibalGroup, SeoContentGap, SeoImproveCandidate } from "@/types/seo/SeoAutopilot";
import { isLocalQuery, isMoneyPage, keywordIntent } from "@/lib/seoIntent";
import { unreadByGoogle } from "@/lib/seoPageDiagnosis";
import type { SeoCenterPage } from "@/types/seo/SeoCenter";

/**
 * Reine Planungslogik des SEO-Autopiloten auf Basis der Search-Console-Daten
 * (Suchanfrage × Seite, 30 Tage) und der Seitenliste des SEO-Centers.
 */

export type QueryPageRow = { keys: string[]; clicks: number; impressions: number; position: number };
type PlanPage = Pick<SeoCenterPage, "id" | "path" | "keyword" | "editable" | "rank" | "inSitemap" | "pageType" | "gsc" | "index">;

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
  return keywordMatchScore(keyword, query) > 0;
}

/**
 * Wie genau passt das Keyword einer Seite zur Anfrage? 0 = deckt sie nicht ab, sonst Anteil der
 * Keyword-Wörter, die in der Anfrage vorkommen (spezifischere Seite gewinnt: „Entrümpelung Siegen“
 * schlägt „Umzug und Entrümpelung Siegen“ bei „entrümpelung siegen“).
 */
export function keywordMatchScore(keyword: string, query: string) {
  const keywordTokens = tokens(keyword);
  const queryTokens = tokens(query);
  if (!keywordTokens.size || !queryTokens.size) return 0;
  const matches = (left: string, right: string) => left.startsWith(right) || right.startsWith(left);
  const shared = [...queryTokens].filter((token) => [...keywordTokens].some((word) => matches(word, token))).length;
  if (shared / queryTokens.size < 0.75) return 0;
  return [...keywordTokens].filter((word) => [...queryTokens].some((token) => matches(word, token))).length / keywordTokens.size;
}

/** Seite, deren Ziel-Keyword die Anfrage am genauesten abdeckt. */
export function bestPageForQuery<T extends { keyword: string }>(query: string, pages: T[]): T | null {
  let best: T | null = null;
  let bestScore = 0;
  pages.forEach((page) => {
    const score = page.keyword ? keywordMatchScore(page.keyword, query) : 0;
    if (score > bestScore) {
      best = page;
      bestScore = score;
    }
  });
  return best;
}

function groupByQuery(rows: QueryPageRow[]) {
  const groups = new Map<string, QueryPageRow[]>();
  rows.forEach((row) => groups.set(row.keys[0], [...(groups.get(row.keys[0]) ?? []), row]));
  return groups;
}

/**
 * Kannibalisierung: Für eine Suchanfrage mit Kaufabsicht bekommen mehrere eigene Seiten je einen
 * nennenswerten Anteil der Impressionen. Marken- und Informationssuchen zählen nicht – dort kostet
 * eine Überschneidung kein Geschäft.
 */
export function findCannibalization(rows: QueryPageRow[], pages: PlanPage[], options = { minImpressions: 10, minShare: 0.15, limit: 15 }): SeoCannibalGroup[] {
  const byPath = new Map(pages.map((page) => [page.path, page]));
  return [...groupByQuery(rows).entries()]
    .flatMap(([query, entries]) => {
      if (keywordIntent(query) !== "money") return [];
      const impressions = entries.reduce((sum, entry) => sum + entry.impressions, 0);
      if (impressions < options.minImpressions) return [];
      const relevant = entries
        .filter((entry) => entry.impressions >= 3 && entry.impressions / impressions >= options.minShare)
        .sort((left, right) => right.impressions - left.impressions);
      if (relevant.length < 2) return [];
      const inGroup = new Set(relevant.map((entry) => pathOfUrl(entry.keys[1])));
      // Eigentlich passende Seite, die Google (noch) nicht zeigt – z. B. /stadt/remscheid/senior-umzug
      // Bei Kaufabsicht kommt nur eine Money Page als Ziel infrage, nie ein Ratgeber
      // „… in der Nähe“ hat keinen festen Ort – dann gibt es keine eindeutige Zielseite
      const target = /in der nähe/iu.test(query) ? undefined : pages.find((candidate) => candidate.inSitemap && isMoneyPage(candidate) && candidate.keyword && !inGroup.has(candidate.path) && keywordCovers(candidate.keyword, query));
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
 * Seiten, die schon ranken, aber besser sein könnten – Money Pages zuerst.
 * Gewertet werden Search-Console-Zeilen auf Position 4–20 (Kaufabsicht: 4–30, weil dort jeder Platz Anfragen bringt),
 * ergänzt um Seiten auf Google-Platz 4–10 laut SERP-Test, solange die Search Console keine Daten hat.
 * Seiten, deren letzte Fassung Google noch nicht gelesen hat, werden ausgelassen.
 */
export function findImprovements(rows: QueryPageRow[], pages: PlanPage[], limit: number): SeoImproveCandidate[] {
  const byPath = new Map(pages.map((page) => [page.path, page]));
  const perPage = new Map<string, { impressions: number; money: number; weighted: number; queries: string[] }>();
  rows.forEach((row) => {
    const intent = keywordIntent(row.keys[0]);
    if (intent === "brand" || row.position < 4 || row.position > (intent === "money" ? 30 : 20)) return;
    const path = pathOfUrl(row.keys[1]);
    const entry = perPage.get(path) ?? { impressions: 0, money: 0, weighted: 0, queries: [] };
    entry.impressions += row.impressions;
    if (intent === "money") entry.money += row.impressions;
    entry.weighted += row.position * row.impressions;
    // Money-Anfragen vorne, damit die Begründung zeigt, worum es geht
    if (intent === "money") entry.queries.unshift(row.keys[0]);
    else entry.queries.push(row.keys[0]);
    perPage.set(path, entry);
  });
  const fromGsc = [...perPage.entries()]
    .filter(([, entry]) => entry.impressions >= 10 || entry.money >= 3)
    .flatMap(([path, entry]) => {
      const page = byPath.get(path);
      if (!page?.editable || unreadByGoogle(page.index)) return [];
      const position = Math.round((entry.weighted / entry.impressions) * 10) / 10;
      const moneyNote = entry.money ? `, davon ${entry.money} mit Kaufabsicht` : "";
      return [{ candidate: { pageId: page.id, path, keyword: page.keyword, position, impressions: entry.impressions, reason: `Ø Position ${position} bei ${entry.impressions} Impressionen${moneyNote} (${entry.queries.slice(0, 3).join(", ")})` }, money: isMoneyPage(page), moneyImpressions: entry.money }];
    });
  const fromRank = pages
    .filter((page) => page.editable && page.inSitemap && !page.gsc?.impressions && !unreadByGoogle(page.index) && page.rank !== null && page.rank >= 4 && page.rank <= 10)
    .map((page) => ({ candidate: { pageId: page.id, path: page.path, keyword: page.keyword, position: page.rank, impressions: 0, reason: `Google-Platz ${page.rank} für „${page.keyword}“` }, money: isMoneyPage(page), moneyImpressions: 0 }));
  const seen = new Set<string>();
  return [...fromGsc, ...fromRank]
    .sort((left, right) => Number(right.money) - Number(left.money) || right.moneyImpressions - left.moneyImpressions || right.candidate.impressions - left.candidate.impressions || (left.candidate.position ?? 99) - (right.candidate.position ?? 99))
    .map((entry) => entry.candidate)
    .filter((candidate) => !seen.has(candidate.pageId) && seen.add(candidate.pageId))
    .slice(0, limit);
}

/**
 * Anfragen mit Kaufabsicht aus dem Einsatzgebiet, für die keine Seite gezielt gebaut ist
 * und für die wir (noch) nicht auf Seite 1 stehen.
 */
export function findContentGaps(rows: QueryPageRow[], pages: PlanPage[], options = { minImpressions: 5, minPosition: 10, limit: 12 }): SeoContentGap[] {
  return [...groupByQuery(rows).entries()]
    .flatMap(([query, entries]) => {
      if (keywordIntent(query) !== "money" || !isLocalQuery(query)) return [];
      const impressions = entries.reduce((sum, entry) => sum + entry.impressions, 0);
      const position = Math.min(...entries.map((entry) => entry.position));
      if (impressions < options.minImpressions || position <= options.minPosition) return [];
      if (pages.some((page) => page.keyword && keywordCovers(page.keyword, query))) return [];
      return [{ query, impressions, position: Math.round(position * 10) / 10 }];
    })
    .sort((left, right) => right.impressions - left.impressions)
    .slice(0, options.limit);
}
