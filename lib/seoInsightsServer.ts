import "server-only";

import { domainToUnicode } from "node:url";
import { normalizePagePath } from "@/lib/contentPages";
import { ownDomain } from "@/lib/dataForSeo";
import { getAdminDatabase } from "@/lib/firebaseAdmin";
import { seoPageName } from "@/lib/seoCenterLabels";
import { listSeoPages, SEO_PAGE_COLLECTION } from "@/lib/seoCenterPages";
import { listRecentEvents } from "@/lib/seoEvents";
import { loadArchive, readArchiveStatus } from "@/lib/seoGscArchive";
import { addDays, firstProvisionalDay, mergeDay, type DaySeries } from "@/lib/seoGscData";
import { buildWeeks, competitorVisibility, estimatedWeight, keywordWeek, MIN_WEIGHT, snapshotBefore, TOP_URLS_WEEKS, weekCells, type SerpSeries } from "@/lib/seoInsights";
import { isMoneyPage, keywordIntent } from "@/lib/seoIntent";
import { readSeoKeywordResearch } from "@/lib/seoKeywordResearch";
import { readSerpHistory, SERP_COLLECTION, type SerpHistory } from "@/lib/seoSerpHistory";
import { TOP_CHANGES } from "@/lib/seoSerpDiff";
import type { InsightEvent, InsightKeyword, InsightPage, SerpHistoryView, SerpKeywordRow, SeoInsights, SiteWeek } from "@/types/seo/SeoInsights";

/** Massenereignisse, die im Wochenbericht nur stören (Google liest Seiten ständig). */
const QUIET_EVENTS = new Set(["index-gelesen", "deploy"]);
const MAX_EVENTS = 1_500;
/** „Feste Konkurrenz“: in den Top 5 jeder dieser letzten Abfragen. */
const STEADY_SNAPSHOTS = 3;

/** Umlaut-Domains lesbar anzeigen (xn--… → ü). */
const readableDomain = (domain: string) => domainToUnicode(domain) || domain;

const normalizeKeyword = (keyword: string) => keyword.toLocaleLowerCase("de-DE").replace(/\s+/gu, " ").trim();

/** Alle Daten für Übersicht, Rankings, SERPs, Wochenvergleich und Konkurrenz – ein Abruf. */
export async function buildSeoInsights(ownerId: string, now = Date.now()): Promise<SeoInsights> {
  const status = await readArchiveStatus(ownerId);
  const domain = ownDomain();
  if (!status.firstDate || !status.lastDate) {
    return { computedAt: now, ownDomain: domain, weeks: [], site: [], keywords: [], pages: [], serpFrom: 0, competitors: [], serpKeywords: [], events: [] };
  }
  const weeks = buildWeeks(status.firstDate, status.lastDate, firstProvisionalDay(now));
  const from = weeks[0]?.from ?? status.lastDate;
  const to = weeks.at(-1)?.to ?? status.lastDate;
  const [archive, pages, research, serpSnapshot, events] = await Promise.all([
    loadArchive(ownerId, from, to),
    listSeoPages(ownerId),
    readSeoKeywordResearch(ownerId),
    getAdminDatabase().collection(SERP_COLLECTION).where("ownerId", "==", ownerId).get(),
    listRecentEvents(ownerId, Date.parse(`${from}T00:00:00Z`)),
  ]);

  const pageByPath = new Map(pages.map((page) => [normalizePagePath(page.path), page]));
  const pageById = new Map(pages.map((page) => [page.id, page]));
  const researchByKeyword = new Map((research?.rows ?? []).map((row) => [normalizeKeyword(row.keyword), row]));

  // Suchanfragen über alle eigenen Seiten zusammenführen
  const recentFrom = addDays(to, -7 * TOP_URLS_WEEKS + 1);
  const byQuery = new Map<string, { series: DaySeries; urls: Map<string, number> }>();
  for (const [path, page] of archive) {
    if (path === "*") continue;
    for (const [query, series] of page.queries) {
      const key = normalizeKeyword(query);
      const entry = byQuery.get(key) ?? { series: {}, urls: new Map<string, number>() };
      let recent = 0;
      for (const [date, value] of Object.entries(series)) {
        entry.series[date] = mergeDay(entry.series[date], value);
        if (date >= recentFrom) recent += value[1];
      }
      if (recent) entry.urls.set(path, (entry.urls.get(path) ?? 0) + recent);
      byQuery.set(key, entry);
    }
  }

  // Seiten mit gespeicherten SERPs je Ziel-Keyword
  const serpHistories = serpSnapshot.docs.map((document) => document.data() as SerpHistory).filter((history) => history.snapshots?.length);
  const serpPageByKeyword = new Map<string, string>();
  for (const history of serpHistories) {
    const page = pageById.get(history.pageId);
    if (page?.keyword && !serpPageByKeyword.has(normalizeKeyword(page.keyword))) serpPageByKeyword.set(normalizeKeyword(page.keyword), page.id);
  }

  const keywords: InsightKeyword[] = [];
  for (const [keyword, entry] of byQuery) {
    const cells = weekCells(entry.series, weeks);
    if (!cells.some(Boolean)) continue;
    const row = researchByKeyword.get(keyword);
    const volume = row?.volume ?? null;
    keywords.push({
      keyword,
      money: keywordIntent(keyword) === "money",
      volume,
      weight: volume ?? Math.max(estimatedWeight(cells), 1),
      cpc: row?.cpc ?? null,
      weeks: cells,
      urls: [...entry.urls.entries()].sort((left, right) => right[1] - left[1]).slice(0, 3),
      serpPageId: serpPageByKeyword.get(keyword) ?? null,
      researchOnly: false,
    });
  }
  // Recherchierte Keywords mit Suchvolumen, bei denen Google uns noch nie zeigt
  for (const row of research?.rows ?? []) {
    const keyword = normalizeKeyword(row.keyword);
    if (!row.volume || byQuery.has(keyword)) continue;
    keywords.push({
      keyword,
      money: keywordIntent(keyword) === "money",
      volume: row.volume,
      weight: row.volume,
      cpc: row.cpc,
      weeks: weeks.map(() => null),
      urls: row.pagePath ? [[normalizePagePath(row.pagePath), 0]] : [],
      serpPageId: serpPageByKeyword.get(keyword) ?? null,
      researchOnly: true,
    });
  }

  // Wochen vor den ersten Suchanfragen-Daten weglassen (das Archiv kennt dort nur Seitenwerte)
  const firstWithQueries = weeks.findIndex((_, index) => keywords.some((keyword) => keyword.weeks[index]));
  if (firstWithQueries > 0) {
    weeks.splice(0, firstWithQueries);
    for (const keyword of keywords) keyword.weeks.splice(0, firstWithQueries);
  }

  const siteDays = archive.get("*")?.days;
  const siteCells = weekCells(siteDays, weeks);
  const site: SiteWeek[] = weeks.map((_, index) => {
    const cell = siteCells[index];
    return { clicks: cell?.[0] ?? 0, impressions: cell?.[1] ?? 0, position: cell?.[2] ?? null, ...keywordWeek(keywords, index) };
  });

  const pageRows: InsightPage[] = [];
  for (const [path, data] of archive) {
    if (path === "*") continue;
    const cells = weekCells(data.days, weeks);
    if (!cells.some(Boolean)) continue;
    const page = pageByPath.get(path);
    pageRows.push({ pageId: page?.id ?? null, path, name: seoPageName({ keyword: page?.keyword, path }), money: page ? isMoneyPage(page) : false, weeks: cells });
  }

  // Konkurrenz: Ziel-Keywords der Money Pages mit gespeicherten SERPs
  const weightByKeyword = new Map(keywords.map((keyword) => [keyword.keyword, keyword.weight]));
  const series: SerpSeries[] = serpHistories.flatMap((history) => {
    const page = pageById.get(history.pageId);
    if (!page?.keyword) return [];
    const key = normalizeKeyword(page.keyword);
    const volume = researchByKeyword.get(key)?.volume;
    const estimate = weightByKeyword.get(key);
    return [{ pageId: page.id, keyword: page.keyword, weight: volume ?? Math.max(estimate ?? 0, MIN_WEIGHT), snapshots: history.snapshots }];
  });
  const { serpFrom, competitors: rawCompetitors } = competitorVisibility(series, weeks, domain);
  const competitors = rawCompetitors.map((entry) => ({ ...entry, domain: readableDomain(entry.domain) }));

  const serpKeywords: SerpKeywordRow[] = series.flatMap((entry) => {
    const own = entry.snapshots.filter((snapshot) => snapshot.keyword === entry.keyword);
    const latest = own.at(-1);
    if (!latest) return [];
    const before = snapshotBefore(own, latest.at);
    // Google mischt die Top 5 von Abfrage zu Abfrage stark: wer in allen letzten Abfragen dabei ist, ist echte Konkurrenz
    const recent = own.slice(-STEADY_SNAPSHOTS);
    const topFive = (snapshot: (typeof own)[number]) => new Set(snapshot.top.filter((item) => item.rank <= TOP_CHANGES && item.domain !== domain).map((item) => item.domain));
    const steady = recent.length >= 2 ? [...recent.map(topFive).reduce((common, next) => new Set([...common].filter((item) => next.has(item))))] : [];
    const page = pageById.get(entry.pageId)!;
    return [{
      pageId: entry.pageId,
      path: page.path,
      keyword: entry.keyword,
      volume: researchByKeyword.get(normalizeKeyword(entry.keyword))?.volume ?? null,
      checkedAt: latest.at,
      ownRank: latest.ownRank,
      ...(before ? { ownRankBefore: before.ownRank } : {}),
      leader: readableDomain(latest.top.find((item) => item.rank === 1)?.domain ?? latest.top[0]?.domain ?? "") || null,
      steady: steady.map(readableDomain),
      features: latest.features,
      snapshots: own.length,
    }];
  });

  const insightEvents: InsightEvent[] = events
    .filter((event) => !QUIET_EVENTS.has(event.type))
    .slice(0, MAX_EVENTS)
    .map((event) => ({ at: event.at, ...(event.endAt ? { endAt: event.endAt } : {}), type: event.type, title: event.title.slice(0, 200), path: event.paths[0] ?? "*" }));

  return { computedAt: now, ownDomain: domain, weeks, site, keywords, pages: pageRows, serpFrom, competitors, serpKeywords, events: insightEvents };
}

/** Alle gespeicherten SERPs einer Seite (für die SERP-Ansicht). */
export async function readSerpHistoryView(ownerId: string, pageId: string): Promise<SerpHistoryView> {
  const [page, snapshots] = await Promise.all([getAdminDatabase().collection(SEO_PAGE_COLLECTION).doc(pageId).get(), readSerpHistory(ownerId, pageId)]);
  if (!page.exists || page.get("ownerId") !== ownerId) throw new Error("Seite nicht gefunden.");
  const readable = snapshots.map((snapshot) => ({ ...snapshot, top: snapshot.top.map((entry) => ({ ...entry, domain: readableDomain(entry.domain) })) }));
  return { pageId, path: String(page.get("path")), keyword: String(page.get("keyword") ?? ""), ownDomain: readableDomain(ownDomain()), snapshots: readable };
}
