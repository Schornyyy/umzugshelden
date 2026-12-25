import "server-only";

import { getAdminDatabase } from "@/lib/firebaseAdmin";
import { normalizePagePath } from "@/lib/contentPages";
import { querySearchAnalytics, type GscRow } from "@/lib/searchConsole";
import { seoPageId } from "@/lib/seoCenterPages";
import { addDays, isoDay, makeDay, mergeDay, monthRange, monthsBetween, replaceDays, PROVISIONAL_DAYS, type DaySeries } from "@/lib/seoGscData";

/**
 * Tägliches Archiv der Search-Console-Werte. Je Seite und Monat ein Dokument (Tageswerte der Seite
 * und je Suchbegriff), dazu je Monat die Werte der ganzen Website.
 * Die Summen je Suchbegriff sind kleiner als die der Seite: Google lässt anonyme Suchanfragen weg.
 */

export const GSC_ARCHIVE_COLLECTION = "seoGsc_umzugshelden";
/** So weit reicht die Search Console zurück. */
const MAX_HISTORY_DAYS = 490;
const ROW_LIMIT = 25_000;
const MAX_DOCUMENT_BYTES = 900_000;
const SITE_KEY = "site";
const MAX_ERRORS = 20;

export type ArchiveDocument = {
  ownerId: string;
  month: string;
  /** `*` = ganze Website. */
  path: string;
  days: DaySeries;
  queries: Array<{ q: string; d: DaySeries }>;
  /** Weitere Teildokumente mit Suchbegriffen, falls eines zu groß würde. */
  part: number;
  updatedAt: number;
};

export type ArchiveStatus = {
  ownerId: string;
  /** Erster Tag mit Daten in der Search Console. */
  firstDate: string | null;
  lastDate: string | null;
  /** Noch rückzufüllende Monate (neueste zuerst). */
  pendingMonths: string[];
  /** Zeilenzahl je Monat: Seite/Tag und Seite/Suchbegriff/Tag. */
  months: Record<string, { pageRows: number; queryRows: number }>;
  backfillCompletedAt: number | null;
  lastDailyAt: number | null;
  errors: Array<{ at: number; message: string }>;
};

const database = () => getAdminDatabase();
const statusReference = (ownerId: string) => database().collection(GSC_ARCHIVE_COLLECTION).doc(`${ownerId}__status`);
const documentId = (ownerId: string, month: string, path: string, part = 0) =>
  `${ownerId}__${month}__${path === "*" ? SITE_KEY : seoPageId(path)}${part ? `__${part}` : ""}`;

export async function readArchiveStatus(ownerId: string): Promise<ArchiveStatus> {
  const data = (await statusReference(ownerId).get()).data() as Partial<ArchiveStatus> | undefined;
  return {
    ownerId,
    firstDate: data?.firstDate ?? null,
    lastDate: data?.lastDate ?? null,
    pendingMonths: data?.pendingMonths ?? [],
    months: data?.months ?? {},
    backfillCompletedAt: data?.backfillCompletedAt ?? null,
    lastDailyAt: data?.lastDailyAt ?? null,
    errors: data?.errors ?? [],
  };
}

async function queryAll(body: Parameters<typeof querySearchAnalytics>[0]) {
  const rows: GscRow[] = [];
  for (let startRow = 0; ; startRow += ROW_LIMIT) {
    const page = await querySearchAnalytics({ ...body, rowLimit: ROW_LIMIT, startRow });
    rows.push(...page);
    if (page.length < ROW_LIMIT) return rows;
  }
}

type PageData = { days: DaySeries; queries: Map<string, DaySeries> };

function add(series: DaySeries, date: string, row: GscRow) {
  series[date] = mergeDay(series[date], makeDay(row.clicks, row.impressions, row.position));
}

/** Zeitraum innerhalb eines Monats abrufen und die Tage im Archiv ersetzen. */
async function syncMonth(ownerId: string, month: string, from: string, to: string, dryRun = false) {
  const [siteRows, pageRows, queryRows] = [
    await queryAll({ startDate: from, endDate: to, dimensions: ["date"] }),
    await queryAll({ startDate: from, endDate: to, dimensions: ["page", "date"] }),
    await queryAll({ startDate: from, endDate: to, dimensions: ["page", "query", "date"] }),
  ];
  const fresh = new Map<string, PageData>();
  const entry = (path: string) => {
    const existing = fresh.get(path);
    if (existing) return existing;
    const created: PageData = { days: {}, queries: new Map() };
    fresh.set(path, created);
    return created;
  };
  for (const row of siteRows) add(entry("*").days, row.keys[0], row);
  for (const row of pageRows) add(entry(normalizePagePath(row.keys[0])).days, row.keys[1], row);
  for (const row of queryRows) {
    const queries = entry(normalizePagePath(row.keys[0])).queries;
    const series = queries.get(row.keys[1]) ?? {};
    add(series, row.keys[2], row);
    queries.set(row.keys[1], series);
  }

  const counts = { pageRows: pageRows.length, queryRows: queryRows.length };
  if (dryRun) return counts;
  const stored = await loadMonth(ownerId, month);
  const paths = new Set([...fresh.keys(), ...stored.keys()]);
  const writes: Array<{ id: string; data: ArchiveDocument | null }> = [];
  const now = Date.now();
  for (const path of paths) {
    const old = stored.get(path);
    const next = fresh.get(path);
    const days = replaceDays(old?.days ?? {}, next?.days ?? {}, from, to);
    const queries = new Set([...(old?.queries.keys() ?? []), ...(next?.queries.keys() ?? [])]);
    const list = [...queries]
      .map((q) => ({ q, d: replaceDays(old?.queries.get(q) ?? {}, next?.queries.get(q) ?? {}, from, to) }))
      .filter((query) => Object.keys(query.d).length);
    // Zu große Dokumente auf mehrere Teile verteilen
    const parts: ArchiveDocument["queries"][] = [[]];
    let size = 0;
    for (const query of list) {
      const bytes = Buffer.byteLength(JSON.stringify(query));
      if (size + bytes > MAX_DOCUMENT_BYTES) {
        parts.push([]);
        size = 0;
      }
      parts.at(-1)!.push(query);
      size += bytes;
    }
    parts.forEach((part, index) =>
      writes.push({ id: documentId(ownerId, month, path, index), data: { ownerId, month, path, days: index ? {} : days, queries: part, part: index, updatedAt: now } }),
    );
    for (let index = parts.length; index < (old?.parts ?? 0); index += 1) writes.push({ id: documentId(ownerId, month, path, index), data: null });
  }
  for (let offset = 0; offset < writes.length; offset += 100) {
    const batch = database().batch();
    writes.slice(offset, offset + 100).forEach((write) => {
      const reference = database().collection(GSC_ARCHIVE_COLLECTION).doc(write.id);
      if (write.data) batch.set(reference, write.data);
      else batch.delete(reference);
    });
    await batch.commit();
  }
  return counts;
}

type StoredPage = { days: DaySeries; queries: Map<string, DaySeries>; parts: number };

function collect(documents: ArchiveDocument[]) {
  const pages = new Map<string, StoredPage>();
  for (const document of documents) {
    const page = pages.get(document.path) ?? { days: {}, queries: new Map(), parts: 0 };
    Object.assign(page.days, document.days);
    for (const query of document.queries ?? []) page.queries.set(query.q, { ...page.queries.get(query.q), ...query.d });
    page.parts = Math.max(page.parts, document.part + 1);
    pages.set(document.path, page);
  }
  return pages;
}

async function loadMonth(ownerId: string, month: string) {
  const snapshot = await database().collection(GSC_ARCHIVE_COLLECTION).where("ownerId", "==", ownerId).where("month", "==", month).get();
  return collect(snapshot.docs.map((document) => document.data() as ArchiveDocument));
}

export type PageArchive = { days: DaySeries; queries: Map<string, DaySeries> };

/** Alle Seiten (und `*` = Website) der Monate zwischen `from` und `to`. */
export async function loadArchive(ownerId: string, from: string, to: string): Promise<Map<string, PageArchive>> {
  const months = await Promise.all(monthsBetween(from, to).map((month) => loadMonth(ownerId, month)));
  const result = new Map<string, PageArchive>();
  for (const month of months) {
    for (const [path, data] of month) {
      const page = result.get(path) ?? { days: {}, queries: new Map() };
      Object.assign(page.days, data.days);
      for (const [query, series] of data.queries) page.queries.set(query, { ...page.queries.get(query), ...series });
      result.set(path, page);
    }
  }
  return result;
}

/** Verlauf einer Seite – ein Lesezugriff je Monat (plus die Werte der Website). */
export async function loadPageArchive(ownerId: string, path: string, from: string, to: string) {
  const normalized = normalizePagePath(path);
  const references = monthsBetween(from, to).flatMap((month) => [
    database().collection(GSC_ARCHIVE_COLLECTION).doc(documentId(ownerId, month, normalized)),
    database().collection(GSC_ARCHIVE_COLLECTION).doc(documentId(ownerId, month, "*")),
  ]);
  const snapshots = await database().getAll(...references);
  const pages = collect(snapshots.flatMap((snapshot) => (snapshot.exists && snapshot.get("ownerId") === ownerId ? [snapshot.data() as ArchiveDocument] : [])));
  const empty = (): PageArchive => ({ days: {}, queries: new Map() });
  return { page: (pages.get(normalized) as PageArchive | undefined) ?? empty(), site: (pages.get("*") as PageArchive | undefined) ?? empty() };
}

/** Trockenlauf der Rückfüllung: Zeilen je Monat zählen, nichts schreiben. */
export async function previewBackfill(ownerId: string, now = Date.now()) {
  const firstDate = await findFirstDate(now);
  if (!firstDate) return { firstDate, months: [] as Array<{ month: string; pageRows: number; queryRows: number }> };
  const yesterday = isoDay(now - 86_400_000);
  const months = [];
  for (const month of monthsBetween(firstDate, yesterday)) {
    const range = monthRange(month, firstDate, yesterday);
    months.push({ month, ...(await syncMonth(ownerId, month, range.from, range.to, true)) });
  }
  return { firstDate, months };
}

/** Erster Tag, für den die Search Console Daten hat. */
async function findFirstDate(now: number) {
  const rows = await queryAll({ startDate: isoDay(now - MAX_HISTORY_DAYS * 86_400_000), endDate: isoDay(now - 86_400_000), dimensions: ["date"] });
  return rows.map((row) => row.keys[0]).sort()[0] ?? null;
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, 300);

/**
 * Ein Schritt des Archivs (Cron): einmal am Tag die letzten 4 Tage ersetzen, danach – solange Zeit
 * bleibt – fehlende Monate rückfüllen. Fehler werden protokolliert, der Rest läuft weiter.
 */
export async function runArchiveStep(ownerId: string, deadlineAt: number, options: { force?: boolean; now?: number } = {}) {
  const now = options.now ?? Date.now();
  const status = await readArchiveStatus(ownerId);
  const messages: string[] = [];
  const yesterday = isoDay(now - 86_400_000);

  if (!status.firstDate) {
    status.firstDate = await findFirstDate(now);
    if (!status.firstDate) return { status, messages: ["Die Search Console hat noch keine Daten."] };
    status.pendingMonths = monthsBetween(status.firstDate, yesterday).reverse();
    status.backfillCompletedAt = null;
  }

  // Täglich die letzten 4 Tage ersetzen (bei Lücken ab dem letzten gespeicherten Tag)
  const dailyDue = options.force || isoDay(status.lastDailyAt ?? 0) !== isoDay(now);
  if (dailyDue) {
    let from = isoDay(now - PROVISIONAL_DAYS * 86_400_000);
    if (status.lastDate && addDays(status.lastDate, -PROVISIONAL_DAYS) < from) from = addDays(status.lastDate, -PROVISIONAL_DAYS);
    try {
      for (const month of monthsBetween(from, yesterday)) {
        const range = monthRange(month, from, yesterday);
        await syncMonth(ownerId, month, range.from, range.to);
      }
      status.lastDailyAt = now;
      status.lastDate = yesterday;
      messages.push(`GSC-Archiv: ${from} bis ${yesterday} aktualisiert`);
    } catch (error) {
      status.errors = [{ at: now, message: `Tageslauf: ${message(error)}` }, ...status.errors].slice(0, MAX_ERRORS);
      messages.push(`GSC-Archiv: Tageslauf fehlgeschlagen – ${message(error)}`);
    }
  }

  while (status.pendingMonths.length && deadlineAt - Date.now() > 8_000) {
    const month = status.pendingMonths[0];
    try {
      const range = monthRange(month, status.firstDate, yesterday);
      status.months[month] = await syncMonth(ownerId, month, range.from, range.to);
      status.pendingMonths = status.pendingMonths.slice(1);
      status.lastDate ??= yesterday;
      messages.push(`GSC-Archiv: ${month} rückgefüllt (${status.months[month].pageRows} + ${status.months[month].queryRows} Zeilen)`);
    } catch (error) {
      status.errors = [{ at: Date.now(), message: `${month}: ${message(error)}` }, ...status.errors].slice(0, MAX_ERRORS);
      messages.push(`GSC-Archiv: ${month} fehlgeschlagen – ${message(error)}`);
      break;
    }
  }
  if (!status.pendingMonths.length) status.backfillCompletedAt ??= Date.now();
  await statusReference(ownerId).set(status);
  return { status, messages };
}

