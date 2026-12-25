/**
 * Jedes Keyword gehört genau einer Seite. Die Zuordnung ist eine Abbildung Keyword → Seite und bleibt
 * bestehen, solange es die Seite gibt. Lücken und Doppelbelegungen werden sichtbar gemacht.
 */
import { pageForKeyword, normalizeKeyword, termOf } from "@/lib/seoKeywordResearchPlan";
import type { SeoCenterPage } from "@/types/seo/SeoCenter";

type PageLike = Pick<SeoCenterPage, "id" | "path" | "keyword" | "pageType" | "locationName" | "inSitemap" | "rank"> & { gsc?: { impressions: number } };

/** Seiten mit Impressionen je Suchanfrage (normalisiert). */
export type Ranking = Map<string, Array<{ path: string; impressions: number }>>;

export const MIN_GAP_VOLUME = 10;

export function assignKeywords(input: {
  keywords: string[];
  existing: Record<string, string>;
  pages: PageLike[];
  cities: string[];
  ranking: Ranking;
}): Record<string, string> {
  const active = input.pages.filter((page) => page.inSitemap);
  const ids = new Set(active.map((page) => page.id));
  const byPath = new Map(active.map((page) => [page.path, page]));
  const result: Record<string, string> = Object.fromEntries(Object.entries(input.existing).filter(([, pageId]) => ids.has(pageId)));
  for (const keyword of input.keywords.map(normalizeKeyword)) {
    if (result[keyword]) continue;
    // Gleiches Ziel-Keyword auf mehreren Seiten: die bei Google sichtbarste bekommt es
    const targets = active.filter((page) => page.keyword && normalizeKeyword(page.keyword) === keyword).sort((left, right) => (right.gsc?.impressions ?? 0) - (left.gsc?.impressions ?? 0) || Number(right.pageType === "stadt-service") - Number(left.pageType === "stadt-service") || left.path.localeCompare(right.path));
    const ranked = [...(input.ranking.get(keyword) ?? [])].sort((left, right) => right.impressions - left.impressions).find((entry) => byPath.has(entry.path));
    const page = targets[0] ?? (termOf(keyword) ? pageForKeyword(keyword, active, input.cities)?.page : undefined) ?? (ranked ? byPath.get(ranked.path) : undefined);
    if (page) result[keyword] = page.id;
  }
  return result;
}

/** Keywords, um die sich mehrere eigene Seiten bemühen (gleiches Ziel oder beide bei Google gezeigt). */
export function doubleCoverage(keywords: string[], pages: PageLike[], ranking: Ranking, minImpressions = 3) {
  return keywords.map(normalizeKeyword).flatMap((keyword) => {
    const paths = new Set([
      ...pages.filter((page) => page.inSitemap && page.keyword && normalizeKeyword(page.keyword) === keyword).map((page) => page.path),
      ...(ranking.get(keyword) ?? []).filter((entry) => entry.impressions >= minImpressions).map((entry) => entry.path),
    ]);
    return paths.size > 1 ? [{ keyword, paths: [...paths].sort() }] : [];
  });
}

/** Reicht das Monatsbudget noch für eine Abfrage mit diesen geschätzten Kosten? */
export const budgetAllows = (spent: number, budget: number, estimate: number) => spent < budget && spent + estimate <= budget;
