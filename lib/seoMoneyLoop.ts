import { windowSinceChange } from "@/lib/seoChange";
import { listPageEvents } from "@/lib/seoEvents";
import { daysBetween, lastFullDay, totalsBetween } from "@/lib/seoGscData";
import { loadPageArchive } from "@/lib/seoGscArchive";
import { berlinDay } from "@/lib/seoHistoryAnalysis";
import "server-only";

import { dataForSeoUnavailableMessage, isDataForSeoConfigured } from "@/lib/dataForSeo";
import { getAdminDatabase } from "@/lib/firebaseAdmin";
import { seoAutopilotReference } from "@/lib/seoAutopilot";
import { listRewriteBackupsSince, undoSeoRewrite } from "@/lib/seoCenterApply";
import { getSeoKeywordReport } from "@/lib/seoCenterKeywords";
import { listSeoPages } from "@/lib/seoCenterPages";
import { getSeoPerformance } from "@/lib/seoCenterPerformance";
import { enqueueSeoApply, runRankTracking, seoRunReference } from "@/lib/seoCenterRun";
import { evaluateMoneyChange, selectMoneyCandidates, type MoneyCandidate } from "@/lib/seoMoneyLoopPlan";
import { isMoneyPage } from "@/lib/seoIntent";
import { googlePosition, unreadByGoogle } from "@/lib/seoPageDiagnosis";
import { readSeoKeywordResearch } from "@/lib/seoKeywordResearch";
import { researchCities } from "@/lib/seoKeywordResearchPlan";
import { buildSeoOpportunities } from "@/lib/seoOpportunities";
import type { SeoCenterPage, SeoGscTotals, SeoKeywordRow } from "@/types/seo/SeoCenter";
import { DEFAULT_MONEY_LOOP_SETTINGS, type SeoMoneyLoopChange, type SeoMoneyLoopSettings, type SeoMoneyLoopState } from "@/types/seo/SeoMoneyLoop";

const LOOP_COLLECTION = "seoMoneyLoop";
const DAY_MS = 24 * 60 * 60 * 1_000;
/** Etwas unter 24 h, damit der tägliche Lauf nicht jeden Tag ein paar Minuten später startet. */
const RUN_INTERVAL_MS = 20 * 60 * 60 * 1_000;
const MAX_CHANGES = 200;
const MAX_LOG = 60;
const EMPTY_TOTALS: SeoGscTotals = { clicks: 0, impressions: 0, ctr: 0, position: null };

export function seoMoneyLoopReference(ownerId: string) {
  return getAdminDatabase().collection(LOOP_COLLECTION).doc(ownerId);
}

function serialize(data: FirebaseFirestore.DocumentData | undefined): SeoMoneyLoopState {
  return {
    settings: { ...DEFAULT_MONEY_LOOP_SETTINGS, ...(data?.settings ?? {}) },
    lastRunAt: typeof data?.lastRunAt === "number" ? data.lastRunAt : null,
    changes: Array.isArray(data?.changes) ? data.changes : [],
    log: Array.isArray(data?.log) ? data.log : [],
  };
}

export async function readSeoMoneyLoop(ownerId: string) {
  return serialize((await seoMoneyLoopReference(ownerId).get()).data());
}

export async function saveSeoMoneyLoopSettings(ownerId: string, settings: SeoMoneyLoopSettings) {
  await seoMoneyLoopReference(ownerId).set({ ownerId, settings }, { merge: true });
  return readSeoMoneyLoop(ownerId);
}

/** Reserviert den Tageslauf, damit sich überlappende Cron-Aufrufe nicht doppelt starten. */
async function claimDailyRun(ownerId: string, force: boolean) {
  const reference = seoMoneyLoopReference(ownerId);
  return getAdminDatabase().runTransaction(async (transaction) => {
    const state = serialize((await transaction.get(reference)).data());
    if (!state.settings.enabled && !force) return null;
    if (!force && state.lastRunAt && Date.now() - state.lastRunAt < RUN_INTERVAL_MS) return null;
    transaction.set(reference, { ownerId, lastRunAt: Date.now() }, { merge: true });
    return state;
  });
}

type PageTotals = Map<string, { gsc: SeoGscTotals; rank: number | null; index: SeoCenterPage["index"] }>;

const pageTotals = (pages: SeoCenterPage[]): PageTotals =>
  new Map(pages.map((page) => [page.id, { gsc: page.gsc ?? EMPTY_TOTALS, rank: googlePosition(page).value, index: page.index }]));
type RewriteBackup = Awaited<ReturnType<typeof listRewriteBackupsSince>>[number];

const changeKey = (change: Pick<SeoMoneyLoopChange, "pageId" | "startedAt">) => `${change.pageId}:${change.startedAt}`;
const errorText = (error: unknown) => (error instanceof Error ? error.message : "Fehler");

/** Neuester Inhalts-Umbau der Seite seit Beginn der Änderung. */
const backupFor = (backups: RewriteBackup[], change: SeoMoneyLoopChange) =>
  backups.filter((entry) => entry.pageId === change.pageId && entry.createdAt >= change.startedAt).sort((left, right) => right.createdAt - left.createdAt)[0];

async function revertChange(ownerId: string, change: SeoMoneyLoopChange, backup: RewriteBackup | undefined, detail: string): Promise<SeoMoneyLoopChange> {
  if (!backup) return { ...change, detail: `${detail} – kein Inhalts-Backup, bitte manuell prüfen` };
  try {
    await undoSeoRewrite(ownerId, backup.auditId, "Money-Page-Automatik");
    return { ...change, verdict: "reverted", detail: `${detail} – Inhalte zurückgesetzt` };
  } catch (error) {
    return { ...change, detail: `${detail} – Zurücksetzen fehlgeschlagen: ${errorText(error)}` };
  }
}

async function archiveTotals(ownerId: string, change: SeoMoneyLoopChange, lastCrawlAt: number | null) {
  const events = await listPageEvents(ownerId, change.path, change.startedAt);
  const read = [...events.filter((event) => event.type === "index-gelesen").map((event) => event.at), ...(lastCrawlAt ? [lastCrawlAt] : [])].filter((at) => at >= change.startedAt).sort((left, right) => left - right)[0];
  if (!read) return null;
  const window = windowSinceChange(berlinDay(read), lastFullDay());
  // Erst ab zwei Wochen nach dem Lesen aussagekräftig
  if (!window || daysBetween(window.from, window.to) < 13) return null;
  const { page } = await loadPageArchive(ownerId, change.path, window.previousFrom, window.to);
  return { before: totalsBetween(page.days, window.previousFrom, window.previousTo), after: totalsBetween(page.days, window.from, window.to) };
}

/** Vorher/nachher vergleichen; mit `revert` werden klar verschlechterte Seiten zurückgesetzt. */
async function evaluateChange(ownerId: string, change: SeoMoneyLoopChange, totals: PageTotals, backups: RewriteBackup[], revert: boolean): Promise<SeoMoneyLoopChange> {
  const current = totals.get(change.pageId);
  const base = { ...change, evaluatedAt: Date.now(), current: current?.gsc ?? EMPTY_TOTALS, rankAfter: current?.rank ?? null };
  if (!current) return { ...base, verdict: "unchanged", detail: "Seite nicht mehr vorhanden" };
  // Aus dem GSC-Archiv: gleich lange Zeiträume vor und nach dem Tag, an dem Google die Änderung gelesen hat
  const archived = await archiveTotals(ownerId, change, current.index?.lastCrawlAt ?? null);
  const result = evaluateMoneyChange(archived?.before ?? change.baseline, archived?.after ?? current.gsc);
  const next: SeoMoneyLoopChange = { ...base, verdict: result.verdict, detail: result.detail };
  return result.verdict === "worse" && revert ? revertChange(ownerId, next, backupFor(backups, change), result.detail) : next;
}

const VERDICT_TEXT: Record<SeoMoneyLoopChange["verdict"], string> = {
  pending: "Kontrolle läuft",
  improved: "verbessert",
  neutral: "unverändert",
  worse: "verschlechtert",
  reverted: "zurückgesetzt",
  unchanged: "übersprungen",
};

/** Erfolgskontrolle aller Änderungen, deren Wartezeit vorbei ist. */
async function evaluateDueChanges(ownerId: string, state: SeoMoneyLoopState, totals: PageTotals, log: string[]) {
  const waitMs = state.settings.evaluateAfterDays * DAY_MS;
  const waited = state.changes.filter((change) => change.verdict === "pending" && Date.now() - change.startedAt >= waitMs);
  // Erst bewerten, wenn Google die geänderte Fassung gelesen hat – sonst würde die alte Fassung gemessen
  const due = waited.filter((change) => {
    const index = totals.get(change.pageId)?.index;
    return !index || !unreadByGoogle({ ...index, contentUpdatedAt: null }, change.startedAt);
  });
  if (waited.length > due.length) log.push(`${waited.length - due.length} Änderungen noch nicht bewertet: Google hat die neuen Fassungen noch nicht gelesen.`);
  if (!due.length) return state.changes;
  const backups = await listRewriteBackupsSince(ownerId, Math.min(...due.map((change) => change.startedAt)));
  const evaluated = new Map<string, SeoMoneyLoopChange>();
  for (const change of due) {
    const next = await evaluateChange(ownerId, change, totals, backups, state.settings.autoRevert);
    log.push(`${change.path}: ${VERDICT_TEXT[next.verdict]} (${next.detail})`);
    evaluated.set(changeKey(change), next);
  }
  return state.changes.map((change) => evaluated.get(changeKey(change)) ?? change);
}

function newChange(page: SeoCenterPage, reason: string, startedAt: number): SeoMoneyLoopChange {
  return { pageId: page.id, path: page.path, keyword: page.keyword, reason, startedAt, baseline: page.gsc ?? EMPTY_TOTALS, rankBefore: googlePosition(page).value, verdict: "pending" };
}

/**
 * Täglicher Lauf der Money-Page-Automatik:
 * 1. Search Console neu abfragen (Seitenwerte und Keywords),
 * 2. fällige Änderungen bewerten und ggf. zurücksetzen,
 * 3. die vielversprechendsten Money Pages neu analysieren und überarbeiten lassen.
 * Gibt null zurück, wenn heute nichts zu tun ist.
 */
export async function runSeoMoneyLoop(ownerId: string, options: { force?: boolean } = {}) {
  const force = options.force === true;
  // Ohne DataForSEO kann dieser Server die Seiten nicht analysieren – Tageslauf einem Server mit Zugang überlassen
  if (!isDataForSeoConfigured()) {
    if (force) throw new Error(dataForSeoUnavailableMessage());
    return null;
  }
  const [autopilot, run] = await Promise.all([seoAutopilotReference(ownerId).get(), seoRunReference(ownerId).get()]);
  if (autopilot.get("status") === "running") {
    if (force) throw new Error("Der Autopilot läuft – bitte abwarten oder stoppen.");
    return null;
  }
  // Im Hintergrund erst nach dem laufenden Lauf; von Hand werden die Seiten an eine laufende Umsetzung angehängt
  if (run.get("status") === "running" && !force) return null;
  const state = await claimDailyRun(ownerId, force);
  if (!state) return null;

  const log: string[] = [];
  const performance = await getSeoPerformance(ownerId, { force: true });
  const pages = await listSeoPages(ownerId);
  const totalsByPage = pageTotals(pages);
  const unread = pages.filter((page) => page.inSitemap && isMoneyPage(page) && unreadByGoogle(page.index)).length;
  if (unread) log.push(`${unread} Money Pages ausgelassen: Google kennt ihre aktuelle Fassung noch nicht.`);

  let changes = state.changes;
  if (performance.gsc.status === "ok") changes = await evaluateDueChanges(ownerId, state, totalsByPage, log);
  else log.push(`Search Console nicht erreichbar – Erfolgskontrolle verschoben (${performance.gsc.message})`);

  const blocked = await blockedPageIds(ownerId, changes, state.settings.evaluateAfterDays);

  let rows: Awaited<ReturnType<typeof getSeoKeywordReport>>["rows"] = [];
  try {
    rows = (await getSeoKeywordReport(ownerId, { force: true })).rows;
  } catch (error) {
    log.push(`Keywords nicht abrufbar – Auswahl nur nach Rankings und Score (${errorText(error)})`);
  }
  const candidates = selectMoneyCandidates(pages, rows, { limit: state.settings.maxPerDay, blockedPageIds: blocked, potential: await potentialByPage(ownerId, pages, rows) });

  const startedAt = Date.now();
  if (candidates.length) {
    await enqueueSeoApply(ownerId, candidates.map((candidate) => candidate.pageId), { forceAudit: true, origin: "money-loop" });
    const byId = new Map(pages.map((page) => [page.id, page]));
    changes = [...candidates.map((candidate) => newChange(byId.get(candidate.pageId)!, candidate.reason, startedAt)), ...changes];
    log.push(`${candidates.length} Money Pages werden überarbeitet: ${candidates.map((candidate) => `${candidate.path} (${candidate.reason})`).join(", ")}`);
  } else {
    log.push("Keine Money Page braucht heute eine Überarbeitung.");
  }

  await seoMoneyLoopReference(ownerId).set(
    JSON.parse(
      JSON.stringify({
        ownerId,
        changes: changes.slice(0, MAX_CHANGES),
        log: [...log.map((message) => ({ at: startedAt, message })), ...state.log].slice(0, MAX_LOG),
      }),
    ),
    { merge: true },
  );
  return { started: candidates.length, messages: log };
}

/* ------------------------------------------------------------------ */
/* Von Hand anstoßen                                                     */
/* ------------------------------------------------------------------ */

/** Seiten mit laufender Erfolgskontrolle oder kürzlichem Umbau (auch durch Autopilot oder von Hand) nicht anfassen. */
async function blockedPageIds(ownerId: string, changes: SeoMoneyLoopChange[], evaluateAfterDays: number) {
  const recent = await listRewriteBackupsSince(ownerId, Date.now() - evaluateAfterDays * DAY_MS);
  return new Set([...changes.filter((change) => change.verdict === "pending").map((change) => change.pageId), ...recent.map((entry) => entry.pageId)]);
}

/** Mögliche Mehr-Klicks je Seite – dieselbe Bewertung wie bei den Aufgaben im SEO-Center. */
async function potentialByPage(ownerId: string, pages: SeoCenterPage[], rows: SeoKeywordRow[]) {
  const research = await readSeoKeywordResearch(ownerId).catch(() => null);
  const { opportunities } = buildSeoOpportunities({ pages, keywordRows: rows, research, cities: researchCities(pages) });
  return new Map(opportunities.filter((entry) => entry.pageId).map((entry) => [entry.pageId!, { clicks: entry.potentialClicks, reason: entry.summary }]));
}

/** Vorschau: welche Money Pages die Automatik als Nächstes überarbeiten würde (zwischengespeicherte Daten). */
export async function previewSeoMoneyCandidates(ownerId: string): Promise<MoneyCandidate[]> {
  const [state, pages, report] = await Promise.all([readSeoMoneyLoop(ownerId), listSeoPages(ownerId), getSeoKeywordReport(ownerId).catch(() => null)]);
  const rows = report?.rows ?? [];
  return selectMoneyCandidates(pages, rows, {
    limit: 15,
    blockedPageIds: await blockedPageIds(ownerId, state.changes, state.settings.evaluateAfterDays),
    potential: await potentialByPage(ownerId, pages, rows),
  });
}

/**
 * Von Hand überarbeitete Money Pages in die Erfolgskontrolle aufnehmen (Ausgangswerte von jetzt).
 * Eine noch offene Kontrolle derselben Seite wird beendet – ihr Vergleich wäre nicht mehr aussagekräftig.
 */
export async function trackSeoMoneyChanges(ownerId: string, pages: SeoCenterPage[], reason: string) {
  const money = pages.filter((page) => isMoneyPage(page));
  if (!money.length) return;
  const state = await readSeoMoneyLoop(ownerId);
  const startedAt = Date.now();
  const ids = new Set(money.map((page) => page.id));
  const previous = state.changes.map((change) =>
    change.verdict === "pending" && ids.has(change.pageId) ? { ...change, verdict: "unchanged" as const, evaluatedAt: startedAt, detail: "vor der Bewertung erneut überarbeitet" } : change,
  );
  const label = money.length === 1 ? money[0].path : `${money.length} Money Pages`;
  await seoMoneyLoopReference(ownerId).set(
    JSON.parse(
      JSON.stringify({
        ownerId,
        changes: [...money.map((page) => newChange(page, reason, startedAt)), ...previous].slice(0, MAX_CHANGES),
        log: [{ at: startedAt, message: `${label}: von Hand zur Überarbeitung eingereiht (${reason})` }, ...state.log].slice(0, MAX_LOG),
      }),
    ),
    { merge: true },
  );
}

/** Eine Money Page sofort überarbeiten (mit Ausgangswerten für die Erfolgskontrolle). */
export async function improveSeoMoneyPage(ownerId: string, pageId: string, reason = "von Hand angestoßen") {
  const page = (await listSeoPages(ownerId)).find((entry) => entry.id === pageId);
  if (!page) throw new Error("Seite nicht gefunden.");
  if (!isMoneyPage(page)) throw new Error("Das ist keine Money Page.");
  if (!page.editable) throw new Error("Diese Seite liegt im Code und kann nicht automatisch überarbeitet werden.");
  const autopilot = await seoAutopilotReference(ownerId).get();
  if (autopilot.get("status") === "running") throw new Error("Der Autopilot läuft – bitte abwarten oder stoppen.");
  const { added } = await enqueueSeoApply(ownerId, [page.id], { forceAudit: true, origin: "money-loop" });
  if (!added) throw new Error(`${page.path} wird bereits überarbeitet.`);
  await trackSeoMoneyChanges(ownerId, [page], reason);
  return readSeoMoneyLoop(ownerId);
}

/** Eine Änderung bewerten oder zurücksetzen (unabhängig von der Wartezeit). */
export async function updateSeoMoneyChange(ownerId: string, target: { pageId: string; startedAt: number }, action: "evaluate" | "revert") {
  const state = await readSeoMoneyLoop(ownerId);
  const change = state.changes.find((entry) => changeKey(entry) === changeKey(target));
  if (!change) throw new Error("Änderung nicht gefunden.");
  if (change.verdict === "reverted") throw new Error("Bereits zurückgesetzt.");
  const backups = await listRewriteBackupsSince(ownerId, change.startedAt);
  let next: SeoMoneyLoopChange;
  if (action === "revert") {
    next = await revertChange(ownerId, { ...change, evaluatedAt: Date.now() }, backupFor(backups, change), "Von Hand zurückgesetzt");
    if (next.verdict !== "reverted") throw new Error(next.detail ?? "Zurücksetzen fehlgeschlagen.");
  } else {
    // aktuelle Search-Console-Werte (höchstens 6 h alt); von Hand wird nie automatisch zurückgesetzt
    await getSeoPerformance(ownerId);
    const pages = await listSeoPages(ownerId);
    next = await evaluateChange(ownerId, change, pageTotals(pages), backups, false);
    const days = Math.round((Date.now() - change.startedAt) / DAY_MS);
    if (days < state.settings.evaluateAfterDays) next = { ...next, detail: `${next.detail} (vorläufig nach ${days} Tagen)` };
  }
  await seoMoneyLoopReference(ownerId).set(
    JSON.parse(
      JSON.stringify({
        changes: state.changes.map((entry) => (changeKey(entry) === changeKey(change) ? next : entry)),
        log: [{ at: Date.now(), message: `${change.path}: ${VERDICT_TEXT[next.verdict]} (${next.detail})` }, ...state.log].slice(0, MAX_LOG),
      }),
    ),
    { merge: true },
  );
  return readSeoMoneyLoop(ownerId);
}

/** Rankings der Money Pages sofort prüfen (die am längsten nicht geprüften zuerst). */
export async function checkSeoMoneyRanks(ownerId: string, deadlineAt: number) {
  if (!isDataForSeoConfigured()) throw new Error(dataForSeoUnavailableMessage());
  return runRankTracking(ownerId, deadlineAt, { moneyOnly: true, ignoreInterval: true });
}

