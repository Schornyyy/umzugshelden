import "server-only";

import { getAdminDatabase } from "@/lib/firebaseAdmin";
import { lastDays, querySearchAnalytics } from "@/lib/searchConsole";
import { listSeoPages } from "@/lib/seoCenterPages";
import { buildKeywordReport, KEYWORD_REPORT_VERSION } from "@/lib/seoKeywordReport";
import type { SeoKeywordReport, SeoKeywordRow } from "@/types/seo/SeoCenter";

const KEYWORD_COLLECTION = "seoCenterKeywords";
const CACHE_MS = 6 * 60 * 60 * 1_000;
const DAYS = 28;
/** Für Analysen reicht ein bis zu 3 Tage alter Bericht – keine Search-Console-Abfrage pro Seite. */
const ANALYSIS_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1_000;
const MEMO_MS = 5 * 60 * 1_000;
const memo = new Map<string, { at: number; rows: Promise<SeoKeywordRow[]> }>();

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

/**
 * Suchanfragen aus dem zwischengespeicherten Bericht für Analysen (bei vielen parallelen
 * Analysen nur ein Lesevorgang je 5 Minuten). Fehlt der Bericht oder ist er älter als 3 Tage,
 * wird er einmal neu erstellt; bei Fehlern leere Liste (die Analyse läuft dann ohne).
 */
export function cachedSeoKeywordRows(ownerId: string): Promise<SeoKeywordRow[]> {
  const hit = memo.get(ownerId);
  if (hit && Date.now() - hit.at < MEMO_MS) return hit.rows;
  const rows = getAdminDatabase()
    .collection(KEYWORD_COLLECTION)
    .doc(ownerId)
    .get()
    .then(async (snapshot) => {
      const generatedAt = Number(snapshot.get("generatedAt") || 0);
      if (snapshot.exists && snapshot.get("version") === KEYWORD_REPORT_VERSION && Date.now() - generatedAt < ANALYSIS_MAX_AGE_MS) return (snapshot.get("rows") ?? []) as SeoKeywordRow[];
      return (await getSeoKeywordReport(ownerId, { force: true })).rows;
    })
    .catch((error: unknown) => {
      console.warn("SEO: Suchanfragen für die Analyse nicht verfügbar", error instanceof Error ? error.message : error);
      memo.delete(ownerId);
      return [] as SeoKeywordRow[];
    });
  memo.set(ownerId, { at: Date.now(), rows });
  return rows;
}
