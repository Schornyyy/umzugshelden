import "server-only";

import { getAdminDatabase } from "@/lib/firebaseAdmin";
import { generationSiteUrl } from "@/lib/generationPagePolicy";
import { SEO_AUDIT_COLLECTION } from "@/lib/seoCenterAudit";
import { SEO_PAGE_COLLECTION } from "@/lib/seoCenterPages";
import { isoDate, lastDays, querySearchAnalytics, SearchConsoleSetupError, type GscRow } from "@/lib/searchConsole";
import { eachDay, scoreTimeline } from "@/lib/seoScoreTimeline";
import type { SeoCenterPage, SeoGscDay, SeoGscTotals, SeoPerformance } from "@/types/seo/SeoCenter";

const PERFORMANCE_COLLECTION = "seoCenterPerformance";
const CACHE_MS = 6 * 60 * 60 * 1_000;
const DAYS = 30;

function totalsOf(rows: GscRow[]): SeoGscTotals {
  const clicks = rows.reduce((sum, row) => sum + row.clicks, 0);
  const impressions = rows.reduce((sum, row) => sum + row.impressions, 0);
  // Position nach Impressionen gewichtet – so wie die Search Console den Durchschnitt bildet
  const weighted = rows.reduce((sum, row) => sum + row.position * row.impressions, 0);
  return {
    clicks,
    impressions,
    ctr: impressions ? clicks / impressions : 0,
    position: impressions ? Math.round((weighted / impressions) * 10) / 10 : null,
  };
}

function pathOf(url: string) {
  try {
    return decodeURI(new URL(url).pathname).replace(/\/+$/u, "") || "/";
  } catch {
    return "";
  }
}

/** Plattform-Score der letzten 30 Tage bis einschließlich heute (eigene Daten sind sofort aktuell). */
async function platformSeries(ownerId: string, pageId?: string): Promise<SeoPerformance["platform"]> {
  const audits = await loadAuditScores(ownerId, pageId);
  const { startDate, endDate } = lastDays(DAYS, 0);
  const daily = scoreTimeline(audits, eachDay(startDate, endDate));
  return {
    daily,
    current: daily.at(-1)?.score ?? null,
    previous: scoreTimeline(audits, [isoDate(new Date(Date.parse(startDate) - 86_400_000))])[0].score,
  };
}

async function loadAuditScores(ownerId: string, pageId?: string) {
  let query = getAdminDatabase().collection(SEO_AUDIT_COLLECTION).where("ownerId", "==", ownerId);
  if (pageId) query = query.where("pageId", "==", pageId);
  const snapshot = await query.select("pageId", "createdAt", "report.score").get();
  return snapshot.docs.map((document) => ({
    pageId: String(document.get("pageId")),
    createdAt: Number(document.get("createdAt")),
    score: Number(document.get("report.score")),
  }));
}

/** Schreibt die 30-Tage-Werte je Seite in die Seitenliste. */
async function storePageTotals(ownerId: string, rows: GscRow[]) {
  const database = getAdminDatabase();
  const byPath = new Map<string, GscRow[]>();
  rows.forEach((row) => {
    const path = pathOf(row.keys[0]);
    if (path) byPath.set(path, [...(byPath.get(path) ?? []), row]);
  });
  const pages = await database.collection(SEO_PAGE_COLLECTION).where("ownerId", "==", ownerId).select("path").get();
  const now = Date.now();
  for (let offset = 0; offset < pages.docs.length; offset += 400) {
    const batch = database.batch();
    pages.docs.slice(offset, offset + 400).forEach((document) => {
      const pageRows = byPath.get(String(document.get("path"))) ?? [];
      batch.update(document.ref, { gsc: { ...totalsOf(pageRows), updatedAt: now } });
    });
    await batch.commit();
  }
}

async function loadGsc(ownerId: string, startDate: string, endDate: string): Promise<SeoPerformance["gsc"]> {
  try {
    const previous = lastDays(DAYS, DAYS + 1);
    const [daily, previousRows, pageRows] = await Promise.all([
      querySearchAnalytics({ startDate, endDate, dimensions: ["date"] }),
      querySearchAnalytics({ ...previous, dimensions: ["date"] }),
      querySearchAnalytics({ startDate, endDate, dimensions: ["page"], rowLimit: 5_000 }),
    ]);
    await storePageTotals(ownerId, pageRows);
    const byDate = new Map(daily.map((row) => [row.keys[0], row]));
    const days: SeoGscDay[] = eachDay(startDate, endDate).map((date) => {
      const row = byDate.get(date);
      return { date, ...(row ? totalsOf([row]) : { clicks: 0, impressions: 0, ctr: 0, position: null }) };
    });
    return { status: "ok", daily: days, totals: totalsOf(daily), previousTotals: totalsOf(previousRows) };
  } catch (error) {
    if (error instanceof SearchConsoleSetupError) return { status: "setup", message: error.message, steps: error.steps };
    return { status: "error", message: error instanceof Error ? error.message : "Search Console nicht erreichbar.", steps: [] };
  }
}

/** Verlauf der letzten 30 Tage (zwischengespeichert, mit `force` neu laden). */
export async function getSeoPerformance(ownerId: string, options: { force?: boolean } = {}): Promise<SeoPerformance> {
  const reference = getAdminDatabase().collection(PERFORMANCE_COLLECTION).doc(ownerId);
  if (!options.force) {
    const cached = await reference.get();
    if (cached.exists && Date.now() - Number(cached.get("generatedAt") || 0) < CACHE_MS) return cached.data() as SeoPerformance;
  }
  const { startDate, endDate } = lastDays(DAYS);
  const [gsc, platform] = await Promise.all([loadGsc(ownerId, startDate, endDate), platformSeries(ownerId)]);
  const performance: SeoPerformance = { generatedAt: Date.now(), startDate, endDate, gsc, platform };
  await reference.set(JSON.parse(JSON.stringify(performance)));
  return performance;
}

/** 30-Tage-Verlauf einer einzelnen Seite (live, nicht zwischengespeichert). */
export async function getSeoPagePerformance(ownerId: string, page: SeoCenterPage): Promise<SeoPerformance> {
  const { startDate, endDate } = lastDays(DAYS);
  const days = eachDay(startDate, endDate);
  const pageUrl = `${generationSiteUrl()}${encodeURI(page.path === "/" ? "/" : page.path)}`;
  let gsc: SeoPerformance["gsc"];
  try {
    const [daily, previousRows] = await Promise.all([
      querySearchAnalytics({ startDate, endDate, dimensions: ["date"], pageEquals: pageUrl }),
      querySearchAnalytics({ ...lastDays(DAYS, DAYS + 1), dimensions: ["date"], pageEquals: pageUrl }),
    ]);
    const byDate = new Map(daily.map((row) => [row.keys[0], row]));
    gsc = {
      status: "ok",
      daily: days.map((date) => {
        const row = byDate.get(date);
        return { date, ...(row ? totalsOf([row]) : { clicks: 0, impressions: 0, ctr: 0, position: null }) };
      }),
      totals: totalsOf(daily),
      previousTotals: totalsOf(previousRows),
    };
  } catch (error) {
    gsc = error instanceof SearchConsoleSetupError
      ? { status: "setup", message: error.message, steps: error.steps }
      : { status: "error", message: error instanceof Error ? error.message : "Search Console nicht erreichbar.", steps: [] };
  }
  return { generatedAt: Date.now(), startDate, endDate, gsc, platform: await platformSeries(ownerId, page.id) };
}
