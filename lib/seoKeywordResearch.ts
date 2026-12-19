import "server-only";

import { dataForSeoUnavailableMessage, fetchKeywordIdeas, fetchKeywordVolumes, isDataForSeoConfigured } from "@/lib/dataForSeo";
import { getAdminDatabase } from "@/lib/firebaseAdmin";
import { getSeoKeywordReport } from "@/lib/seoCenterKeywords";
import { listSeoPages } from "@/lib/seoCenterPages";
import { buildResearchRows, buildResearchTerms, isUsableIdea, normalizeKeyword, researchCandidates, researchCities, researchKeywordsOfPage, termOf } from "@/lib/seoKeywordResearchPlan";
import type { SeoKeywordResearch } from "@/types/seo/SeoKeywordResearch";

const RESEARCH_COLLECTION = "seoKeywordResearch";
export const KEYWORD_RESEARCH_VERSION = 1;
/** Suchvolumen ändern sich langsam – monatlich neu abfragen genügt. */
const REFRESH_INTERVAL_MS = 30 * 24 * 60 * 60 * 1_000;
/** Start-Keywords für den Keyword-Planer: die gefragtesten Keywords (2 Aufrufe à 20). */
const IDEA_SEEDS = 40;
const MEMO_MS = 5 * 60 * 1_000;
const memo = new Map<string, { at: number; research: Promise<SeoKeywordResearch | null> }>();

const reference = (ownerId: string) => getAdminDatabase().collection(RESEARCH_COLLECTION).doc(ownerId);

export async function readSeoKeywordResearch(ownerId: string): Promise<SeoKeywordResearch | null> {
  const snapshot = await reference(ownerId).get();
  if (!snapshot.exists || snapshot.get("version") !== KEYWORD_RESEARCH_VERSION) return null;
  return snapshot.data() as SeoKeywordResearch;
}

/**
 * Keyword-Recherche: Suchvolumen für jede Leistung in jedem Ort, echte Suchanfragen aus der
 * Search Console und neue Ideen aus dem Google-Keyword-Planer (Kosten ca. 0,30–0,40 $).
 */
export async function refreshSeoKeywordResearch(ownerId: string): Promise<SeoKeywordResearch> {
  if (!isDataForSeoConfigured()) throw new Error(dataForSeoUnavailableMessage());
  const [pages, report] = await Promise.all([listSeoPages(ownerId), getSeoKeywordReport(ownerId).catch(() => null)]);
  const cities = researchCities(pages);
  if (!cities.length) throw new Error("Keine Stadtseiten gefunden – bitte zuerst die Sitemap einlesen.");
  const gscRows = report?.rows ?? [];
  const grid = researchCandidates(cities).map((candidate) => candidate.keyword);
  // Echte Suchanfragen mit Kaufabsicht zu unseren Leistungen gleich mit abfragen (kostet nichts extra im selben Aufruf)
  const gscKeywords = gscRows.filter((row) => row.intent === "money" && row.impressions > 0 && termOf(row.query)).map((row) => normalizeKeyword(row.query));
  const { volumes, cost: volumeCost } = await fetchKeywordVolumes([...grid, ...gscKeywords]);

  const known = new Set([...grid, ...gscKeywords]);
  const seeds = [...volumes].filter((entry) => (entry.volume ?? 0) >= 10).sort((left, right) => (right.volume ?? 0) - (left.volume ?? 0)).slice(0, IDEA_SEEDS).map((entry) => entry.keyword);
  const ideaResults = await Promise.all([seeds.slice(0, 20), seeds.slice(20, 40)].filter((batch) => batch.length).map((batch) => fetchKeywordIdeas(batch)));
  const ideas = ideaResults.flatMap((result) => result.ideas).filter((idea) => !known.has(normalizeKeyword(idea.keyword)) && isUsableIdea(idea.keyword, cities));

  const rows = buildResearchRows({
    keywords: [
      ...grid.map((keyword) => ({ keyword, source: "grid" as const })),
      ...gscKeywords.map((keyword) => ({ keyword, source: "gsc" as const })),
      ...ideas.map((idea) => ({ keyword: idea.keyword, source: "idea" as const })),
    ],
    volumes: [...volumes, ...ideas],
    gscRows,
    pages,
    cities,
  });
  const research: SeoKeywordResearch = {
    generatedAt: Date.now(),
    version: KEYWORD_RESEARCH_VERSION,
    checked: known.size + ideas.length,
    cost: Math.round((volumeCost + ideaResults.reduce((sum, result) => sum + result.cost, 0)) * 1_000) / 1_000,
    rows: rows.sort((left, right) => (right.volume ?? 0) - (left.volume ?? 0) || right.impressions - left.impressions),
    terms: buildResearchTerms(rows, pages),
  };
  await reference(ownerId).set(JSON.parse(JSON.stringify(research)));
  memo.delete(ownerId);
  return research;
}

/** Für den Cron: einmal im Monat neu recherchieren. Liefert eine Meldung, wenn etwas getan wurde. */
export async function refreshDueKeywordResearch(ownerId: string) {
  if (!isDataForSeoConfigured()) return null;
  const snapshot = await reference(ownerId).get();
  const fresh = snapshot.get("version") === KEYWORD_RESEARCH_VERSION && Date.now() - Number(snapshot.get("generatedAt") || 0) < REFRESH_INTERVAL_MS;
  const attempted = Number(snapshot.get("attemptedAt") || 0);
  // Nach einem Fehler höchstens einmal am Tag erneut versuchen
  if (fresh || Date.now() - attempted < 24 * 60 * 60 * 1_000) return null;
  await reference(ownerId).set({ attemptedAt: Date.now() }, { merge: true });
  const research = await refreshSeoKeywordResearch(ownerId);
  return `Keyword-Recherche aktualisiert: ${research.rows.length} Keywords mit Nachfrage (${research.cost.toFixed(2)} $).`;
}

/** Nebenkeywords mit Suchvolumen für die Analyse einer Seite (zwischengespeichert, ohne neue Abfrage). */
export async function researchKeywordsForPage(ownerId: string, pageId: string) {
  const hit = memo.get(ownerId);
  const research =
    hit && Date.now() - hit.at < MEMO_MS
      ? hit.research
      : readSeoKeywordResearch(ownerId).catch((error: unknown) => {
          console.warn("SEO: Keyword-Recherche nicht lesbar", error instanceof Error ? error.message : error);
          return null;
        });
  if (!hit || Date.now() - hit.at >= MEMO_MS) memo.set(ownerId, { at: Date.now(), research });
  const loaded = await research;
  return loaded ? researchKeywordsOfPage(loaded.rows, pageId) : [];
}
