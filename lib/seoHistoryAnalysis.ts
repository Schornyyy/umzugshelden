import "server-only";

import { normalizePagePath } from "@/lib/contentPages";
import { getAdminDatabase } from "@/lib/firebaseAdmin";
import { findCauses, readAfter, type CauseInput, type OwnChange } from "@/lib/seoCauses";
import { compareSeries, dropStart, isWorse, verdictBasis, windowOfDays, windowSinceChange, type Comparison, type Window } from "@/lib/seoChange";
import { listSeoPages, SEO_PAGE_COLLECTION } from "@/lib/seoCenterPages";
import { addEvents, listRecentEvents, type NewEvent } from "@/lib/seoEvents";
import { addDays, berlinDay, lastFullDay, totalsBetween, type DaySeries } from "@/lib/seoGscData";
import { loadArchive, type PageArchive } from "@/lib/seoGscArchive";
import { isMoneyPage } from "@/lib/seoIntent";
import { readSeoKeywordResearch } from "@/lib/seoKeywordResearch";
import { normalizeKeyword } from "@/lib/seoKeywordResearchPlan";
import { SERP_COLLECTION, type SerpHistory } from "@/lib/seoSerpHistory";
import { confirmedChanges, featureNames, type SerpSnapshot } from "@/lib/seoSerpDiff";
import { nextTask, type TaskState } from "@/lib/seoTasks";
import { ownDomain } from "@/lib/dataForSeo";
import type { SeoCenterPage } from "@/types/seo/SeoCenter";
import type { HistoryOverview, OverviewRow, PageAnalysis, QueryChange, SeoEvent } from "@/types/seo/SeoHistory";
import type { SeoResearchRow } from "@/types/seo/SeoKeywordResearch";

export const ANALYSIS_COLLECTION = "seoAnalysis_umzugshelden";
const HISTORY_DAYS = 90;
const MAX_QUERIES = 40;
/** So viele gefallene Money Pages bekommen je Lauf eine vorgezogene Top-5-Abfrage. */
const MAX_PRIORITY_CHECKS = 20;

const database = () => getAdminDatabase();
const analysisReference = (ownerId: string, key: string) => database().collection(ANALYSIS_COLLECTION).doc(`${ownerId}__${key}`);

/** Datum (deutsche Zeit) eines Zeitpunkts. */
export { berlinDay };

const clean = <T,>(value: T) => JSON.parse(JSON.stringify(value)) as T;

export type QueryIndex = Map<string, Array<{ path: string; current: number; previous: number }>>;

export function queryIndex(archive: Map<string, PageArchive>, window: Window): QueryIndex {
  const index: QueryIndex = new Map();
  for (const [path, data] of archive) {
    if (path === "*") continue;
    for (const [query, series] of data.queries) {
      const entry = { path, current: totalsBetween(series, window.from, window.to).impressions, previous: totalsBetween(series, window.previousFrom, window.previousTo).impressions };
      index.set(query, [...(index.get(query) ?? []), entry]);
    }
  }
  return index;
}

/** Suchanfragen, die von dieser Seite zu einer anderen eigenen Seite gewandert sind. */
function takeovers(path: string, data: PageArchive | undefined, index: QueryIndex) {
  const result: CauseInput["cannibal"] = [];
  for (const query of data?.queries.keys() ?? []) {
    const entries = index.get(query) ?? [];
    const own = entries.find((entry) => entry.path === path);
    if (!own || own.previous < 5 || own.current > own.previous / 2) continue;
    const other = entries.filter((entry) => entry.path !== path && entry.current >= Math.max(5, own.current) && entry.current > entry.previous).sort((left, right) => right.current - left.current)[0];
    if (other) result.push({ query, path: other.path, impressions: other.current, ownBefore: own.previous, ownNow: own.current });
  }
  return result.sort((left, right) => right.ownBefore - left.ownBefore);
}

/** Neue oder aufgestiegene Wettbewerber und neue Blöcke seit `since`. */
export function serpSignals(snapshots: SerpSnapshot[], since: string) {
  const competitors = new Map<string, CauseInput["competitors"][number]>();
  const serpFeatures: CauseInput["serpFeatures"] = [];
  for (let index = 2; index < snapshots.length; index += 1) {
    for (const change of confirmedChanges(snapshots, index, ownDomain())) {
      const date = berlinDay(change.at);
      if (date < since) continue;
      if (change.kind === "neu") competitors.set(change.domain!, { domain: change.domain!, rank: change.rank!, date, isNew: true, portal: change.portal === true });
      else if (change.kind === "block-neu") serpFeatures.push({ feature: change.feature!, date });
    }
  }
  return { competitors: [...competitors.values()].sort((left, right) => left.rank - right.rank), serpFeatures };
}

/** Zeile der Keyword-Recherche zum Hauptkeyword, sonst das gefragteste Keyword der Seite. */
export function mainResearchRow(rows: SeoResearchRow[], page: Pick<SeoCenterPage, "id" | "keyword">) {
  const own = rows.filter((row) => row.pageId === page.id);
  return own.find((row) => row.keyword === normalizeKeyword(page.keyword)) ?? [...own].sort((left, right) => (right.volume ?? 0) - (left.volume ?? 0))[0] ?? null;
}

/** Suchvolumen des letzten Monats gegenüber dem Schnitt der drei Monate davor. */
export function demandRatio(row: (SeoResearchRow & { monthly?: number[] }) | null) {
  const monthly = row?.monthly;
  if (monthly && monthly.length >= 4) {
    const before = monthly.slice(-4, -1).reduce((sum, value) => sum + value, 0) / 3;
    return before ? monthly.at(-1)! / before : null;
  }
  return row?.trend !== null && row?.trend !== undefined ? 1 + row.trend : null;
}

type Sources = {
  archive: Map<string, PageArchive>;
  index: QueryIndex;
  events: SeoEvent[];
  eventsByPath: Map<string, SeoEvent[]>;
  serp: Map<string, SerpSnapshot[]>;
  research: SeoResearchRow[];
  end: string;
};

export function analyzePage(ownerId: string, page: SeoCenterPage, sources: Sources): PageAnalysis {
  const { end } = sources;
  const path = normalizePagePath(page.path);
  const data = sources.archive.get(path);
  const series: DaySeries = data?.days ?? {};
  const site = sources.archive.get("*")?.days ?? {};
  const w7 = compareSeries(series, windowOfDays(7, end));
  const d28 = compareSeries(series, windowOfDays(28, end));
  // Ist in 28 Tagen nichts zu sehen, aber die letzte Woche schlecht, zählt die Woche
  const primary: Comparison = !isWorse(d28) && isWorse(w7) ? w7 : d28;

  const events = sources.eventsByPath.get(page.path) ?? [];
  const changes: OwnChange[] = events
    .filter((event) => event.type === "aenderung" || event.type === "vorlage" || event.type === "deploy")
    .map((event) => ({ date: berlinDay(event.at), versionId: event.versionId, summary: event.detail, trigger: event.trigger ?? "skript" }));
  const crawls = [
    ...events.filter((event) => event.type === "index-gelesen").map((event) => berlinDay(event.at)),
    ...(page.index?.lastCrawlAt ? [berlinDay(page.index.lastCrawlAt)] : []),
  ];
  const canonical = page.index?.googleCanonical ?? null;
  const index = page.index
    ? { indexed: page.index.indexed, coverage: page.index.coverage, checkedAt: berlinDay(page.index.checkedAt), canonicalOther: canonical && normalizePagePath(canonical) !== path ? canonical : null }
    : null;

  const row = mainResearchRow(sources.research, page);
  const snapshots = sources.serp.get(page.id) ?? [];
  const siteComparison = compareSeries(site, primary.window);
  const causes = findCauses({
    comparison: primary,
    dropStart: dropStart(series, primary.window),
    changes,
    index,
    crawls,
    site: { current: siteComparison.current.impressions, previous: siteComparison.previous.impressions },
    demandRatio: demandRatio(row),
    ...serpSignals(snapshots, primary.window.previousFrom),
    googleUpdates: sources.events.filter((event) => event.type === "google-update").map((event) => ({ title: event.title, from: berlinDay(event.at), to: berlinDay(event.endAt ?? event.at) })),
    cannibal: takeovers(path, data, sources.index),
  });

  const latest = [...changes].sort((left, right) => (left.date < right.date ? 1 : -1))[0];
  const readDate = latest ? readAfter(latest.date, crawls) : null;
  const sinceWindow = readDate ? windowSinceChange(readDate, end) : null;

  const window = d28.window;
  const queries: QueryChange[] = [...(data?.queries ?? [])]
    .map(([query, querySeries]) => {
      const result = compareSeries(querySeries, window);
      return { query, verdict: result.verdict, basis: verdictBasis(result), current: result.current, previous: result.previous };
    })
    .filter((query) => query.current.impressions || query.previous.impressions)
    .sort((left, right) => right.current.impressions + right.previous.impressions - left.current.impressions - left.previous.impressions)
    .slice(0, MAX_QUERIES);

  return {
    ownerId,
    pageId: page.id,
    path: page.path,
    computedAt: Date.now(),
    end,
    w7,
    d28,
    sinceChange: sinceWindow ? { ...compareSeries(series, sinceWindow), changeDate: latest.date, readDate: readDate! } : null,
    queries,
    causes,
    task: isMoneyPage(page)
      ? nextTask({
          url: page.url,
          keyword: page.keyword,
          causes,
          position: d28.current.position,
          impressions: d28.current.impressions,
          ctr: d28.current.ctr,
          volume: row?.volume ?? null,
          mapPack: featureNames(snapshots.at(-1)?.features ?? []).includes("Kartenblock"),
          today: berlinDay(Date.now()),
        })
      : null,
  };
}

async function loadSources(ownerId: string, end: string): Promise<Sources> {
  const [archive, events, serpSnapshot, research] = await Promise.all([
    loadArchive(ownerId, addDays(end, -HISTORY_DAYS), end),
    listRecentEvents(ownerId, Date.parse(end) - HISTORY_DAYS * 86_400_000),
    database().collection(SERP_COLLECTION).where("ownerId", "==", ownerId).get(),
    readSeoKeywordResearch(ownerId),
  ]);
  const eventsByPath = new Map<string, SeoEvent[]>();
  for (const event of events) for (const path of event.paths) if (path !== "*") eventsByPath.set(path, [...(eventsByPath.get(path) ?? []), event]);
  return {
    archive,
    index: queryIndex(archive, windowOfDays(28, end)),
    events,
    eventsByPath,
    serp: new Map(serpSnapshot.docs.map((document) => document.data() as SerpHistory).map((history) => [history.pageId, history.snapshots])),
    research: research?.rows ?? [],
    end,
  };
}

function overviewRow(page: SeoCenterPage, analysis: PageAnalysis): OverviewRow {
  return {
    pageId: page.id,
    path: page.path,
    keyword: page.keyword,
    money: isMoneyPage(page),
    verdict: analysis.d28.verdict,
    weekVerdict: analysis.w7.verdict,
    basis: verdictBasis(analysis.d28),
    weekBasis: verdictBasis(analysis.w7),
    current: analysis.d28.current,
    previous: analysis.d28.previous,
    week: { current: analysis.w7.current, previous: analysis.w7.previous },
    cause: (analysis.causes.causes[0]?.text ?? analysis.causes.note).slice(0, 180),
    causeStatus: analysis.causes.status,
    task: analysis.task ? { ...analysis.task, reason: analysis.task.reason.slice(0, 220) } : null,
  };
}

/** Saison und Nachfrage als Ereignisse festhalten (Website: Impressionen, Seite: Suchvolumen). */
function demandEvents(sources: Sources, pages: SeoCenterPage[]): NewEvent[] {
  const events: NewEvent[] = [];
  const site = compareSeries(sources.archive.get("*")?.days, windowOfDays(28, sources.end));
  const month = sources.end.slice(0, 7);
  if (site.impressions && site.impressions !== "stabil" && site.previous.impressions >= 200) {
    const change = Math.round((site.current.impressions / site.previous.impressions - 1) * 100);
    events.push({ key: [month, site.impressions], paths: ["*"], at: Date.parse(sources.end), type: "nachfrage", title: `Ganze Website ${change > 0 ? "häufiger" : "seltener"} gezeigt (${change > 0 ? "+" : ""}${change} %)`, detail: `Wie oft gezeigt in 28 Tagen: ${site.previous.impressions} → ${site.current.impressions}.`, source: "Search Console" });
  }
  for (const page of pages) {
    if (!isMoneyPage(page)) continue;
    const row = mainResearchRow(sources.research, page);
    const ratio = demandRatio(row);
    if (!row?.volume || ratio === null || Math.abs(ratio - 1) < 0.3) continue;
    events.push({ key: [page.id, month], paths: [page.path], at: Date.parse(sources.end), type: "nachfrage", title: `Suchvolumen für „${row.keyword}“ ${ratio > 1 ? "gestiegen" : "gesunken"}`, detail: `Zuletzt ${ratio > 1 ? "+" : ""}${Math.round((ratio - 1) * 100)} % gegenüber den Vormonaten, Ø ${row.volume} Suchen pro Monat.`, source: "DataForSEO (Suchvolumen)" });
  }
  return events;
}

/** Suchanfragen, die von einer Money Page zu einer anderen eigenen Seite gewandert sind. */
function cannibalEvents(sources: Sources, pages: SeoCenterPage[]): NewEvent[] {
  const month = sources.end.slice(0, 7);
  return pages.filter(isMoneyPage).flatMap((page) => {
    const path = normalizePagePath(page.path);
    return takeovers(path, sources.archive.get(path), sources.index)
      .slice(0, 3)
      .map((entry) => ({ key: [page.id, entry.query, entry.path, month], paths: [page.path], at: Date.parse(sources.end), type: "kannibalisierung" as const, title: `Andere eigene Seite wird für „${entry.query}“ gezeigt`, detail: `${entry.path} wird dafür jetzt ${entry.impressions}-mal gezeigt, diese Seite ${entry.ownNow}-mal statt ${entry.ownBefore}-mal (28 Tage).`, source: "Search Console" }));
  });
}

/** Gefallene Money Pages beim nächsten Rank-Tracking zuerst prüfen (Top 5 nach starken Veränderungen). */
async function prioritizeSerpChecks(rows: OverviewRow[], sources: Sources, now: number) {
  const due = rows
    .filter((row) => row.money && (row.verdict === "gefallen" || row.weekVerdict === "gefallen" || row.verdict === "verschwunden"))
    .filter((row) => now - (sources.serp.get(row.pageId)?.at(-1)?.at ?? 0) > 2 * 86_400_000)
    .sort((left, right) => (right.task?.impact ?? 0) - (left.task?.impact ?? 0))
    .slice(0, MAX_PRIORITY_CHECKS);
  if (!due.length) return 0;
  const batch = database().batch();
  due.forEach((row) => batch.update(database().collection(SEO_PAGE_COLLECTION).doc(row.pageId), { rankCheckedAt: 0 }));
  await batch.commit();
  return due.length;
}

/** Alle Seiten auswerten und speichern (einmal am Tag im Cron). */
export async function computeHistory(ownerId: string, options: { now?: number } = {}) {
  const now = options.now ?? Date.now();
  const end = lastFullDay(now);
  const [allPages, sources] = await Promise.all([listSeoPages(ownerId), loadSources(ownerId, end)]);
  const pages = allPages.filter((page) => page.inSitemap);
  await addEvents(ownerId, [...demandEvents(sources, pages), ...cannibalEvents(sources, pages)]);
  const analyses = pages.map((page) => analyzePage(ownerId, page, sources));
  for (let offset = 0; offset < analyses.length; offset += 200) {
    const batch = database().batch();
    analyses.slice(offset, offset + 200).forEach((analysis) => batch.set(analysisReference(ownerId, analysis.pageId), clean(analysis)));
    await batch.commit();
  }
  const site = sources.archive.get("*")?.days;
  const overview: HistoryOverview = {
    ownerId,
    computedAt: now,
    end,
    site: { w7: compareSeries(site, windowOfDays(7, end)), d28: compareSeries(site, windowOfDays(28, end)) },
    rows: pages.map((page, index) => overviewRow(page, analyses[index])),
  };
  await analysisReference(ownerId, "overview").set(clean(overview));
  const prioritized = await prioritizeSerpChecks(overview.rows, sources, now);
  return { pages: analyses.length, tasks: analyses.filter((analysis) => analysis.task).length, prioritized, bytes: Buffer.byteLength(JSON.stringify(overview)) };
}

/** Eine Seite sofort neu auswerten (nach Wiederherstellen). */
export async function computePage(ownerId: string, pageId: string) {
  const end = lastFullDay();
  const [pages, sources] = await Promise.all([listSeoPages(ownerId), loadSources(ownerId, end)]);
  const page = pages.find((entry) => entry.id === pageId);
  if (!page) throw new Error("Seite nicht gefunden.");
  const analysis = analyzePage(ownerId, page, sources);
  await analysisReference(ownerId, pageId).set(clean(analysis));
  return analysis;
}

export async function readOverview(ownerId: string) {
  return ((await analysisReference(ownerId, "overview").get()).data() as HistoryOverview | undefined) ?? null;
}

export async function readPageAnalysis(ownerId: string, pageId: string) {
  const data = (await analysisReference(ownerId, pageId).get()).data() as PageAnalysis | undefined;
  return data?.ownerId === ownerId ? data : null;
}

export async function readTaskStates(ownerId: string): Promise<Record<string, TaskState>> {
  return ((await analysisReference(ownerId, "tasks").get()).get("states") as Record<string, TaskState>) ?? {};
}

export async function saveTaskState(ownerId: string, pageId: string, state: TaskState) {
  await analysisReference(ownerId, "tasks").set({ ownerId, states: { [pageId]: state } }, { merge: true });
}
