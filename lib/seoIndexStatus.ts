import { addEvents, type NewEvent } from "@/lib/seoEvents";
import { unreadByGoogle } from "@/lib/seoPageDiagnosis";
import "server-only";

import { getAdminDatabase } from "@/lib/firebaseAdmin";
import { generationSiteUrl } from "@/lib/generationPagePolicy";
import { inspectUrl } from "@/lib/searchConsole";
import { listSeoPages, SEO_PAGE_COLLECTION } from "@/lib/seoCenterPages";
import { isMoneyPage } from "@/lib/seoIntent";
import { readSeoPageUpdatedAt } from "@/lib/seoPageTarget";
import type { SeoCenterPage, SeoIndexStatus } from "@/types/seo/SeoCenter";

const DAY_MS = 24 * 60 * 60 * 1_000;
/** Google erlaubt 2.000 URL-Prüfungen am Tag und 600 je Minute – weit über dem, was hier anfällt. */
const CHECKS_PER_CALL = 40;
const PARALLEL = 8;
const CHECK_INTERVAL_MS = 7 * DAY_MS;
/** Money Pages, die Google noch nicht (aktuell) kennt, öfter prüfen. */
const PENDING_INTERVAL_MS = 2 * DAY_MS;

function canonicalPath(url: string | null) {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.origin !== generationSiteUrl()) return url;
    return decodeURI(parsed.pathname).replace(/\/+$/u, "") || "/";
  } catch {
    return url;
  }
}

/** Was sich seit der letzten Prüfung geändert hat: gelesen, Index-Status, Hauptadresse. */
export function indexEvents(page: Pick<SeoCenterPage, "path" | "index">, index: SeoIndexStatus): NewEvent[] {
  const previous = page.index;
  const events: NewEvent[] = [];
  const base = { paths: [page.path], source: "Google-Index (URL-Prüfung)" };
  const read = (status: SeoIndexStatus) => status.lastCrawlAt !== null && status.contentUpdatedAt !== null && status.lastCrawlAt >= status.contentUpdatedAt;
  // Erster Besuch nach einer Änderung: ab jetzt wirkt die neue Fassung
  if (read(index) && !(previous && read(previous) && previous.contentUpdatedAt === index.contentUpdatedAt)) {
    events.push({ ...base, key: [page.path, index.contentUpdatedAt!], at: index.lastCrawlAt!, type: "index-gelesen", title: "Google hat die neue Fassung gelesen", detail: "Ab diesem Tag zeigen die Zahlen die Wirkung der Änderung." });
  }
  if (previous && (previous.indexed !== index.indexed || previous.coverage !== index.coverage)) {
    events.push({ ...base, key: [page.path, index.coverage, index.checkedAt], at: index.checkedAt, type: "index-status", title: index.indexed ? "Jetzt im Google-Index" : previous.indexed ? "Nicht mehr im Google-Index" : "Index-Status geändert", detail: `„${previous.coverage}“ → „${index.coverage}“` });
  }
  if (previous?.googleCanonical && index.googleCanonical && previous.googleCanonical !== index.googleCanonical) {
    events.push({ ...base, key: [page.path, index.googleCanonical, index.checkedAt], at: index.checkedAt, type: "canonical", title: "Google wählt eine andere Hauptadresse", detail: `${previous.googleCanonical} → ${index.googleCanonical}` });
  }
  return events;
}

/** Indexstatus einer Seite direkt bei Google abfragen (URL-Prüfung der Search Console) und speichern. */
export async function refreshIndexStatus(ownerId: string, page: SeoCenterPage): Promise<SeoIndexStatus> {
  const [result, contentUpdatedAt] = await Promise.all([inspectUrl(page.url), readSeoPageUpdatedAt(ownerId, page)]);
  const index: SeoIndexStatus = {
    indexed: result.verdict === "PASS",
    coverage: result.coverageState,
    lastCrawlAt: result.lastCrawlTime ? Date.parse(result.lastCrawlTime) : null,
    googleCanonical: canonicalPath(result.googleCanonical),
    contentUpdatedAt,
    checkedAt: Date.now(),
  };
  await getAdminDatabase().collection(SEO_PAGE_COLLECTION).doc(page.id).update({ index });
  await addEvents(ownerId, indexEvents(page, index)).catch((error: unknown) => console.warn("SEO: Index-Ereignis nicht gespeichert", error instanceof Error ? error.message : error));
  return index;
}

/** Hintergrund: am längsten nicht geprüfte Seiten zuerst, Money Pages vor Ratgebern. */
export async function refreshDueIndexStatuses(ownerId: string, deadlineAt: number) {
  const now = Date.now();
  const due = (await listSeoPages(ownerId))
    .filter((page) => page.inSitemap)
    // Money Pages, die nicht im Index sind oder deren Änderung Google noch nicht gelesen hat, öfter prüfen
    .filter((page) => now - (page.index?.checkedAt ?? 0) > (isMoneyPage(page) && page.index && (!page.index.indexed || unreadByGoogle(page.index)) ? PENDING_INTERVAL_MS : CHECK_INTERVAL_MS))
    .sort((left, right) => Number(isMoneyPage(right)) - Number(isMoneyPage(left)) || (left.index?.checkedAt ?? 0) - (right.index?.checkedAt ?? 0))
    .slice(0, CHECKS_PER_CALL);
  let checked = 0;
  let next = 0;
  let failure: string | null = null;
  await Promise.all(
    Array.from({ length: PARALLEL }, async () => {
      while (next < due.length && !failure && deadlineAt - Date.now() > 25_000) {
        const page = due[next];
        next += 1;
        try {
          await refreshIndexStatus(ownerId, page);
          checked += 1;
        } catch (error) {
          // z. B. Tageslimit oder fehlende Rechte: betrifft alle weiteren Seiten
          failure = error instanceof Error ? error.message : String(error);
        }
      }
    }),
  );
  if (failure) console.warn(`SEO: Indexstatus nicht abrufbar – ${failure}`);
  return { checked, due: due.length };
}
