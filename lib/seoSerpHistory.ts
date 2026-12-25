import "server-only";

import { isDirectoryDomain, ownDomain } from "@/lib/dataForSeo";
import { getAdminDatabase } from "@/lib/firebaseAdmin";
import { addEvents, type NewEvent } from "@/lib/seoEvents";
import { isMoneyPage } from "@/lib/seoIntent";
import { confirmedChanges, MIN_GAP_MS, type ConfirmedChange, type SerpSnapshot } from "@/lib/seoSerpDiff";
import type { SeoCenterPage, SeoSerpResult } from "@/types/seo/SeoCenter";

/**
 * SERP-Verlauf je Money Page. Nutzt die ohnehin laufenden SERP-Abfragen (Rank-Tracking alle
 * 3 Tage, Analysen) – es entstehen keine zusätzlichen Kosten. Gespeichert werden die Top 10
 * (bis Dezember 2026 nur die Top 5) höchstens alle 2 Tage; Ereignisse entstehen erst, wenn zwei
 * Abfragen dasselbe in den Top 5 zeigen.
 */

export const SERP_COLLECTION = "seoSerp_umzugshelden";
const MAX_SNAPSHOTS = 40;
/** So viele Treffer je Abfrage werden gespeichert (die Abfrage liefert die Top 10). */
const SERP_DEPTH = 10;

export type SerpHistory = { ownerId: string; pageId: string; path: string; snapshots: SerpSnapshot[] };

const reference = (ownerId: string, pageId: string) => getAdminDatabase().collection(SERP_COLLECTION).doc(`${ownerId}__${pageId}`);

export function snapshotOf(keyword: string, serp: { ownRank: number | null; results: SeoSerpResult[]; features: string[] }, at: number): SerpSnapshot {
  return {
    at,
    keyword,
    ownRank: serp.ownRank,
    top: serp.results.filter((result) => result.rank <= SERP_DEPTH).map((result) => ({ rank: result.rank, domain: result.domain, url: result.url, title: result.title.slice(0, 160), portal: isDirectoryDomain(result.domain) })),
    features: serp.features,
  };
}

export async function readSerpHistory(ownerId: string, pageId: string): Promise<SerpSnapshot[]> {
  const snapshot = await reference(ownerId, pageId).get();
  return snapshot.get("ownerId") === ownerId ? ((snapshot.get("snapshots") as SerpSnapshot[]) ?? []) : [];
}

/** Neuen Stand anhängen; null, wenn er zu dicht auf den letzten folgt. */
export function appendSnapshot(stored: SerpSnapshot[], next: SerpSnapshot) {
  const last = stored.at(-1);
  if (last && last.keyword === next.keyword && next.at - last.at < MIN_GAP_MS) return null;
  const snapshots = [...stored, next].slice(-MAX_SNAPSHOTS);
  return { snapshots, changes: confirmedChanges(snapshots, snapshots.length - 1, ownDomain()) };
}

export function serpEvents(page: { id: string; path: string }, snapshot: SerpSnapshot, changes: ConfirmedChange[]): NewEvent[] {
  return changes.map((change) => ({
    key: [page.id, change.kind, change.domain ?? change.feature ?? "", change.at],
    paths: [page.path],
    at: change.at,
    type: "serp" as const,
    title: change.text,
    detail: `Zweimal bestätigt in der Top-5-Abfrage für „${snapshot.keyword}“${snapshot.ownRank ? `, wir auf Platz ${snapshot.ownRank} (SERP-Test)` : ", wir nicht in den Top 10 (SERP-Test)"}.`,
    source: "DataForSEO (SERP-Test)",
  }));
}

export function saveSerpHistory(history: SerpHistory) {
  return reference(history.ownerId, history.pageId).set(history);
}

export async function recordSerpSnapshot(
  ownerId: string,
  page: Pick<SeoCenterPage, "id" | "path" | "pageType" | "keyword">,
  serp: { ownRank: number | null; results: SeoSerpResult[]; features: string[] },
  at: number,
) {
  if (!isMoneyPage(page) || !serp.results.length) return;
  try {
    const next = snapshotOf(page.keyword, serp, at);
    const appended = appendSnapshot(await readSerpHistory(ownerId, page.id), next);
    if (!appended) return;
    await saveSerpHistory({ ownerId, pageId: page.id, path: page.path, snapshots: appended.snapshots });
    await addEvents(ownerId, serpEvents(page, next, appended.changes));
  } catch (error) {
    console.warn(`SEO: Top-5-Verlauf für ${page.path} nicht gespeichert`, error instanceof Error ? error.message : error);
  }
}
