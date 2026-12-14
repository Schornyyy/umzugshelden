import "server-only";

import { getAdminDatabase } from "@/lib/firebaseAdmin";
import { lastDays, querySearchAnalytics } from "@/lib/searchConsole";
import { listSeoPages } from "@/lib/seoCenterPages";
import { buildKeywordReport, KEYWORD_REPORT_VERSION } from "@/lib/seoKeywordReport";
import type { SeoKeywordReport } from "@/types/seo/SeoCenter";

const KEYWORD_COLLECTION = "seoCenterKeywords";
const CACHE_MS = 6 * 60 * 60 * 1_000;
const DAYS = 28;

/** Keyword-Übersicht der letzten 28 Tage mit Vergleich zu den 28 Tagen davor (6 h zwischengespeichert). */
export async function getSeoKeywordReport(ownerId: string, options: { force?: boolean } = {}): Promise<SeoKeywordReport> {
  const reference = getAdminDatabase().collection(KEYWORD_COLLECTION).doc(ownerId);
  if (!options.force) {
    const cached = await reference.get();
    const fresh = Date.now() - Number(cached.get("generatedAt") || 0) < CACHE_MS && cached.get("version") === KEYWORD_REPORT_VERSION;
    if (cached.exists && fresh) return cached.data() as SeoKeywordReport;
  }
  const current = lastDays(DAYS);
  const previous = lastDays(DAYS, DAYS + 1);
  const [currentRows, previousRows, pages] = await Promise.all([
    querySearchAnalytics({ ...current, dimensions: ["query", "page"], rowLimit: 25_000 }),
    querySearchAnalytics({ ...previous, dimensions: ["query", "page"], rowLimit: 25_000 }),
    listSeoPages(ownerId),
  ]);
  const report: SeoKeywordReport = { generatedAt: Date.now(), ...current, days: DAYS, version: KEYWORD_REPORT_VERSION, rows: buildKeywordReport(currentRows, previousRows, pages) };
  await reference.set(report);
  return report;
}
