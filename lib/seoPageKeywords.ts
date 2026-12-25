import "server-only";

import { assertDataForSeoBudget, readDataForSeoUsage } from "@/lib/dataForSeoBudget";
import { dataForSeoUnavailableMessage, fetchKeywordIdeas, fetchKeywordVolumes, isDataForSeoConfigured, type KeywordVolume } from "@/lib/dataForSeo";
import { normalizePagePath } from "@/lib/contentPages";
import { getAdminDatabase } from "@/lib/firebaseAdmin";
import { listSeoPages } from "@/lib/seoCenterPages";
import { addDays, lastFullDay, totalsBetween } from "@/lib/seoGscData";
import { loadArchive, type PageArchive } from "@/lib/seoGscArchive";
import { keywordIntent } from "@/lib/seoIntent";
import { assignKeywords, doubleCoverage, MIN_GAP_VOLUME, type Ranking } from "@/lib/seoKeywordAssignment";
import { readSeoKeywordResearch } from "@/lib/seoKeywordResearch";
import { isUsableIdea, normalizeKeyword, RESEARCH_TERMS, researchCities, termOf } from "@/lib/seoKeywordResearchPlan";
import type { SeoCenterPage } from "@/types/seo/SeoCenter";
import type { PageKeywordRow, PageKeywords } from "@/types/seo/SeoKeywordResearch";

/** Keyword-Recherche je Seite bzw. Thema, von Hand ausgelöst – ergänzt die monatliche Recherche. */

const RESEARCH_COLLECTION = "seoKeywordResearch";
/** Geschätzte Kosten je Abfrage (Google-Ads-Volumen bis 1.000 Keywords bzw. Ideen). */
export const COST_PER_REQUEST_USD = 0.09;
const MAX_CANDIDATES = 200;
const MAX_RUNS = 6;

const reference = (ownerId: string, key: string) => getAdminDatabase().collection(RESEARCH_COLLECTION).doc(`${ownerId}__${key}`);

type StoredVolume = { keyword: string; volume: number | null; cpc: number | null; monthly: number[] };
type Run = { at: number; cost: number; topic: string | null; volumes: StoredVolume[] };

export const estimateResearchCost = (withIdeas: boolean) => COST_PER_REQUEST_USD * (withIdeas ? 2 : 1);

async function loadRanking(ownerId: string) {
  const end = lastFullDay();
  const from = addDays(end, -27);
  const archive = await loadArchive(ownerId, addDays(end, -89), end);
  const ranking: Ranking = new Map();
  for (const [path, data] of archive) {
    if (path === "*") continue;
    for (const [query, series] of data.queries) {
      const impressions = totalsBetween(series, addDays(end, -89), end).impressions;
      if (impressions) ranking.set(normalizeKeyword(query), [...(ranking.get(normalizeKeyword(query)) ?? []), { path, impressions }]);
    }
  }
  return { archive, ranking, from, end };
}

async function context(ownerId: string) {
  const [pages, loaded, research, stored] = await Promise.all([
    listSeoPages(ownerId),
    loadRanking(ownerId),
    readSeoKeywordResearch(ownerId),
    reference(ownerId, "assignments").get(),
  ]);
  const normalized = pages.map((page) => ({ ...page, path: normalizePagePath(page.path) }));
  return { pages: normalized, cities: researchCities(pages), research, existing: (stored.get("map") as Record<string, string>) ?? {}, ...loaded };
}

/** Leistung × Ort und Synonyme einer Seite. */
function variantsOf(page: SeoCenterPage, cities: string[]) {
  const segment = page.pageType === "stadt-service" ? page.path.split("/").at(-1) : null;
  const keywordTerm = termOf(page.keyword);
  const serviceKeys = segment ? [segment] : page.pageType === "stadt" ? ["umzugsservice", "entruempelung"] : keywordTerm ? [keywordTerm.serviceKey] : [];
  const city = cities.includes(page.locationName) && page.pageType !== "home" && page.pageType !== "static" ? page.locationName : null;
  return RESEARCH_TERMS.filter((definition) => (serviceKeys as string[]).includes(definition.serviceKey)).flatMap((definition) => definition.grid.map((word) => (city ? `${word} ${city}` : word)));
}

function queriesOf(archive: Map<string, PageArchive>, path: string) {
  return [...(archive.get(normalizePagePath(path))?.queries.keys() ?? [])].filter((query) => termOf(query));
}

function candidatesFor(input: { page: SeoCenterPage | null; topic: string | null; cities: string[]; archive: Map<string, PageArchive> }) {
  const { page, topic, cities } = input;
  const list = page
    ? [page.keyword, ...variantsOf(page, cities), ...queriesOf(input.archive, page.path)]
    : [topic!, ...cities.map((city) => `${topic} ${city}`)];
  return [...new Set(list.map(normalizeKeyword).filter(Boolean))].slice(0, MAX_CANDIDATES);
}

/** Vorschau: was abgefragt würde, was es kostet und ob das Budget reicht. */
export async function previewKeywordResearch(ownerId: string, input: { pageId?: string; topic?: string; withIdeas?: boolean }) {
  const [data, usage] = await Promise.all([context(ownerId), readDataForSeoUsage(ownerId, { fresh: true })]);
  const page = input.pageId ? data.pages.find((entry) => entry.id === input.pageId) ?? null : null;
  const topic = input.topic?.trim() || null;
  if (input.pageId && !page) throw new Error("Seite nicht gefunden.");
  if (!page && !topic) throw new Error("Bitte eine Seite oder ein Thema angeben.");
  if (topic && !termOf(topic)) throw new Error("Zu diesem Thema bieten wir keine Leistung an – recherchiert werden nur unsere Leistungen.");
  const keywords = candidatesFor({ page, topic, cities: data.cities, archive: data.archive });
  const estimate = estimateResearchCost(input.withIdeas === true);
  return { keywords, estimate, spent: usage.spent, budget: usage.budget, allowed: usage.spent < usage.budget && usage.spent + estimate <= usage.budget };
}

export async function runKeywordResearch(ownerId: string, input: { pageId?: string; topic?: string; withIdeas?: boolean; maxCostUsd?: number }) {
  if (!isDataForSeoConfigured()) throw new Error(dataForSeoUnavailableMessage());
  const preview = await previewKeywordResearch(ownerId, input);
  if (input.maxCostUsd !== undefined && preview.estimate > input.maxCostUsd) {
    throw new Error(`Die Recherche würde etwa ${preview.estimate.toFixed(2)} $ kosten – mehr als die Grenze von ${input.maxCostUsd.toFixed(2)} $.`);
  }
  await assertDataForSeoBudget(preview.estimate, ownerId);
  const data = await context(ownerId);
  const { volumes, cost } = await fetchKeywordVolumes(preview.keywords);
  const all: KeywordVolume[] = [...volumes];
  let total = cost;
  if (input.withIdeas) {
    const seeds = [...volumes].sort((left, right) => (right.volume ?? 0) - (left.volume ?? 0)).slice(0, 20).map((entry) => entry.keyword);
    const ideas = await fetchKeywordIdeas(seeds.length ? seeds : preview.keywords.slice(0, 20));
    total += ideas.cost;
    const known = new Set(volumes.map((entry) => normalizeKeyword(entry.keyword)));
    all.push(...ideas.ideas.filter((idea) => !known.has(normalizeKeyword(idea.keyword)) && isUsableIdea(idea.keyword, data.cities)));
  }
  const run: Run = {
    at: Date.now(),
    cost: Math.round(total * 1_000) / 1_000,
    topic: input.pageId ? null : input.topic!.trim(),
    volumes: all.filter((entry) => entry.volume !== null || preview.keywords.includes(normalizeKeyword(entry.keyword))).map((entry) => ({ keyword: normalizeKeyword(entry.keyword), volume: entry.volume, cpc: entry.cpc, monthly: entry.monthly })),
  };
  const key = input.pageId ? `page__${input.pageId}` : `topic__${encodeURIComponent(normalizeKeyword(input.topic!))}`;
  const stored = ((await reference(ownerId, key).get()).get("runs") as Run[] | undefined) ?? [];
  await reference(ownerId, key).set(JSON.parse(JSON.stringify({ ownerId, runs: [run, ...stored].slice(0, MAX_RUNS) })));
  const assignments = assignKeywords({ keywords: run.volumes.map((entry) => entry.keyword), existing: data.existing, pages: data.pages, cities: data.cities, ranking: data.ranking });
  await reference(ownerId, "assignments").set({ ownerId, map: assignments, updatedAt: Date.now() });
  return { cost: run.cost, keywords: run.volumes.length };
}

/** Keywords einer Seite (bzw. eines Themas): Volumen, Verlauf, Kaufabsicht, Platz, Zuordnung. */
export async function readPageKeywords(ownerId: string, input: { pageId?: string; topic?: string }): Promise<PageKeywords> {
  const data = await context(ownerId);
  const page = input.pageId ? data.pages.find((entry) => entry.id === input.pageId) ?? null : null;
  const key = input.pageId ? `page__${input.pageId}` : `topic__${encodeURIComponent(normalizeKeyword(input.topic ?? ""))}`;
  const runs = ((await reference(ownerId, key).get()).get("runs") as Run[] | undefined) ?? [];

  const volumes = new Map<string, StoredVolume>();
  // Monatliche Recherche weiterverwenden, neuere Einzelabfragen überschreiben sie
  for (const row of data.research?.rows ?? []) {
    if (page ? row.pageId === page.id : false) volumes.set(row.keyword, { keyword: row.keyword, volume: row.volume, cpc: row.cpc, monthly: row.monthly ?? [] });
  }
  for (const run of [...runs].reverse()) for (const entry of run.volumes) volumes.set(entry.keyword, entry);
  if (page) {
    for (const keyword of [page.keyword, ...queriesOf(data.archive, page.path)].map(normalizeKeyword).filter(Boolean)) {
      if (!volumes.has(keyword)) volumes.set(keyword, { keyword, volume: null, cpc: null, monthly: [] });
    }
  }
  const keywords = [...volumes.keys()];
  const assignments = assignKeywords({ keywords, existing: data.existing, pages: data.pages, cities: data.cities, ranking: data.ranking });
  const byId = new Map(data.pages.map((entry) => [entry.id, entry]));

  const own = page ? data.archive.get(page.path) : null;
  const rows: PageKeywordRow[] = [...volumes.values()].map((entry) => {
    const owner = assignments[entry.keyword] ? byId.get(assignments[entry.keyword]) ?? null : null;
    const measured = page ? own : owner ? data.archive.get(owner.path) : null;
    const series = [...(measured?.queries ?? [])].find(([query]) => normalizeKeyword(query) === entry.keyword)?.[1];
    const totals = totalsBetween(series, data.from, data.end);
    return {
      keyword: entry.keyword,
      volume: entry.volume,
      monthly: entry.monthly,
      cpc: entry.cpc,
      intent: keywordIntent(entry.keyword),
      position: totals.position,
      impressions: totals.impressions,
      clicks: totals.clicks,
      ownerPageId: owner?.id ?? null,
      ownerPath: owner?.path ?? null,
    };
  });
  rows.sort((left, right) => (right.volume ?? 0) - (left.volume ?? 0) || right.impressions - left.impressions);
  return {
    rows,
    gaps: rows.filter((row) => !row.ownerPageId && (row.volume ?? 0) >= MIN_GAP_VOLUME).map((row) => row.keyword),
    doubles: doubleCoverage(keywords, data.pages, data.ranking),
    lastRunAt: runs[0]?.at ?? null,
    lastCost: runs[0]?.cost ?? null,
    monthlyResearchAt: data.research?.generatedAt ?? null,
  };
}
