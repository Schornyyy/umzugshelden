import { DataForSeoBudgetError } from "@/lib/dataForSeoBudget";
import type { ChangeContext, ChangeTrigger } from "@/types/seo/SeoHistory";
import "server-only";

import { FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
import { getAdminDatabase } from "@/lib/firebaseAdmin";
import { generateGeminiJson } from "@/lib/gemini";
import { applySeoMeta, applySeoRewrite } from "@/lib/seoCenterApply";
import { remainingApiTime } from "@/lib/apiDeadline";
import { DataForSeoAuthError, DataForSeoBusyError, dataForSeoUnavailableMessage, isDataForSeoConfigured } from "@/lib/dataForSeo";
import { auditSeoPage, checkSeoPageRank, getSeoAudit, SEO_AUDIT_COLLECTION } from "@/lib/seoCenterAudit";
import { listSeoPages, SEO_PAGE_COLLECTION } from "@/lib/seoCenterPages";
import { isMoneyPage } from "@/lib/seoIntent";
import { diagnoseMaps, MAPS_DISTANCE_BANDS } from "@/lib/seoMapsDiagnosis";
import { getOwnMapsProfile } from "@/lib/seoMapsProfile";
import { googlePosition } from "@/lib/seoPageDiagnosis";
import type { SeoCenterAudit, SeoCenterPage, SeoCenterRun, SeoMapsFactor, SeoRunMode, SeoSiteSummary } from "@/types/seo/SeoCenter";

const RUN_COLLECTION = "seoCenterRuns";
const SITE_COLLECTION = "seoCenterSite";
/** Seiten, die ein Worker je Schritt parallel bearbeitet. */
export const SEO_ITEMS_PER_STEP = 6;
/** Reservierte Seiten eines abgebrochenen Workers werden danach neu vergeben. */
const LEASE_GRACE_MS = 10_000;
const RANK_CHECK_INTERVAL_MS = 7 * 24 * 60 * 60 * 1_000;
/** Money Pages bringen Anfragen – ihre Positionen werden häufiger geprüft. */
const MONEY_RANK_CHECK_INTERVAL_MS = 3 * 24 * 60 * 60 * 1_000;
const RANK_CHECKS_PER_CALL = 8;
/** Ältere Analysen werden vor dem Umsetzen erneuert. */
const AUDIT_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1_000;

export function seoRunReference(ownerId: string) {
  return getAdminDatabase().collection(RUN_COLLECTION).doc(ownerId);
}

type RunResult = SeoCenterRun["results"][number];

type StepOutcome = { result: RunResult } | { item: WorkItem; message: string };

/** Eine Seite in Bearbeitung (Umsetzung: mehrere Schritte je Seite). */
type WorkItem = {
  pageId: string;
  path: string;
  actions: string[];
  scoreBefore?: number | null;
  busyUntil: number;
  attempts?: number;
  /** Wer die Umsetzung angestoßen hat (steht an jeder Version). */
  origin?: ChangeTrigger;
  /** In diesem Lauf bereits neu analysiert (bei forceAudit). */
  audited?: boolean;
};

/** Fehlversuche je Seite: allgemein bzw. bei vorübergehenden Störungen der Dienste. */
const MAX_ATTEMPTS = 3;
const MAX_TRANSIENT_ATTEMPTS = 5;
const PERMANENT_ERROR = /kein Keyword|nicht gefunden|liegt im Code|keine Pagebuilder|Monatsbudget/iu;
/** Langsame oder gestörte Dienste (DataForSEO, Gemini) – die Seite klappt meist beim nächsten Versuch. */
const TRANSIENT_ERROR = /keine Antwort nach|Zeitlimit|Zeitüberschreitung|internal|temporar|try again|ausgelastet|HTTP (?:429|5\d\d)/iu;

/** Vorübergehende Störungen nur als kurze Warnung loggen, echte Fehler mit Stacktrace. */
function logStepError(kind: "audit" | "apply", item: WorkItem, error: unknown) {
  // Ausgelastet bzw. abgelehnte Zugangsdaten (einmal von dataForSeo geloggt): nichts abgefragt
  if (error instanceof DataForSeoBusyError || error instanceof DataForSeoAuthError) return;
  const message = errorText(error);
  if (TRANSIENT_ERROR.test(message)) console.warn(`SEO ${kind}: ${item.path} – ${message} (neuer Versuch folgt)`);
  else console.error(`SEO ${kind} failed`, item.pageId, error);
}

function retryOrFail(item: WorkItem, error: unknown, path: string): StepOutcome {
  const message = errorText(error);
  // Ausgelastet oder Zugang dieses Servers abgelehnt = nichts abgefragt: zählt nicht als Fehlversuch,
  // die Seite übernimmt ein Server mit gültigem Zugang
  const notAttempted = error instanceof DataForSeoBusyError || error instanceof DataForSeoAuthError;
  const attempts = (item.attempts ?? 0) + (notAttempted ? 0 : 1);
  const maxAttempts = TRANSIENT_ERROR.test(message) ? MAX_TRANSIENT_ATTEMPTS : MAX_ATTEMPTS;
  if (attempts < maxAttempts && !PERMANENT_ERROR.test(message)) {
    return { item: { ...item, path, attempts }, message: `${path}: neuer Versuch (${attempts}/${maxAttempts - 1}) nach „${message.slice(0, 80)}“` };
  }
  return { result: { pageId: item.pageId, path, status: "failed", error: message, finishedAt: Date.now() } };
}

const doneCount = (stats: FirebaseFirestore.DocumentData | undefined) =>
  Number(stats?.audited || 0) + Number(stats?.applied || 0) + Number(stats?.skipped || 0) + Number(stats?.failed || 0);

export function serializeSeoRun(data: FirebaseFirestore.DocumentData): SeoCenterRun {
  const progress = (data.progress ?? {}) as Record<string, WorkItem>;
  return {
    mode: data.mode === "apply" ? "apply" : "audit",
    status: data.status,
    total: Array.isArray(data.queue) ? data.queue.length : 0,
    cursor: doneCount(data.stats),
    stats: {
      audited: Number(data.stats?.audited || 0),
      applied: Number(data.stats?.applied || 0),
      skipped: Number(data.stats?.skipped || 0),
      failed: Number(data.stats?.failed || 0),
    },
    active: Object.values(progress).map((item) => ({ pageId: item.pageId, path: item.path, actions: item.actions ?? [] })),
    results: Array.isArray(data.results) ? data.results.slice(-20).reverse() : [],
    lastError: data.lastError ?? null,
    startedAt: Number(data.startedAt || 0),
    finishedAt: data.finishedAt ? Number(data.finishedAt) : null,
  };
}

type RunOptions = { forceAudit?: boolean; autopilotRunId?: string; origin?: ChangeTrigger };

const originsFor = (pageIds: string[], origin: ChangeTrigger | undefined) => (origin ? Object.fromEntries(pageIds.map((id) => [id, origin])) : {});

function newRunDocument(ownerId: string, pageIds: string[], mode: SeoRunMode, options: RunOptions) {
  return {
    ownerId,
    mode,
    // Umsetzung: jede Seite zuerst neu analysieren, auch wenn schon etwas umgesetzt wurde
    forceAudit: options.forceAudit ?? false,
    autopilotRunId: options.autopilotRunId ?? null,
    origins: originsFor(pageIds, options.origin),
    status: "running",
    queue: pageIds,
    cursor: 0,
    progress: {},
    stats: { audited: 0, applied: 0, skipped: 0, failed: 0 },
    results: [],
    lastError: null,
    startedAt: Date.now(),
    finishedAt: null,
  };
}

export async function startSeoRun(
  ownerId: string,
  pageIds: string[],
  mode: SeoRunMode = "audit",
  options: RunOptions = {},
) {
  await seoRunReference(ownerId).set(newRunDocument(ownerId, pageIds, mode, options));
}

/**
 * Seiten zur Umsetzung einreihen: Läuft schon eine manuelle Umsetzung, werden sie hinten
 * angehängt (bereits wartende Seiten nicht doppelt), sonst startet ein neuer Lauf.
 * Analyse-Läufe und Läufe des Autopiloten werden nicht überschrieben.
 */
export async function enqueueSeoApply(ownerId: string, pageIds: string[], options: RunOptions = {}) {
  const reference = seoRunReference(ownerId);
  return getAdminDatabase().runTransaction(async (transaction) => {
    const data = (await transaction.get(reference)).data();
    if (data?.status !== "running") {
      transaction.set(reference, newRunDocument(ownerId, pageIds, "apply", options));
      return { started: true, added: pageIds.length };
    }
    if (data.mode !== "apply" || data.autopilotRunId) {
      throw new Error(data.autopilotRunId ? "Der Autopilot baut gerade Seiten um – bitte abwarten oder stoppen." : "Gerade läuft eine Analyse – bitte abwarten oder pausieren.");
    }
    const queue = (data.queue ?? []) as string[];
    const waiting = new Set([...queue.slice(Number(data.cursor || 0)), ...Object.values((data.progress ?? {}) as Record<string, WorkItem>).map((item) => item.pageId)]);
    const added = [...new Set(pageIds)].filter((id) => !waiting.has(id));
    // Neu analysieren gilt dann für alle noch offenen Seiten des Laufs (sonst würden bereits umgesetzte übersprungen)
    const upgrade = options.forceAudit && !data.forceAudit ? { forceAudit: true } : {};
    const origins = { ...(data.origins ?? {}), ...originsFor(added, options.origin) };
    if (added.length) transaction.update(reference, { queue: [...queue, ...added], origins, ...upgrade });
    return { started: false, added: added.length };
  });
}

function errorText(error: unknown) {
  return error instanceof Error ? error.message.slice(0, 300) : "Fehler";
}

/**
 * Reserviert Arbeit für einen Worker (Transaktion): zuerst Seiten, deren
 * Bearbeitung unterbrochen wurde oder auf den nächsten Schritt wartet, dann neue
 * Seiten aus der Warteschlange. So können beliebig viele Worker parallel laufen.
 */
async function claimWork(reference: FirebaseFirestore.DocumentReference, deadlineAt: number) {
  return getAdminDatabase().runTransaction(async (transaction) => {
    const snapshot = await transaction.get(reference);
    const data = snapshot.data();
    if (!data || data.status !== "running") return { status: String(data?.status ?? "missing"), items: [] as Array<[string, WorkItem]>, mode: "audit" as SeoRunMode, forceAudit: false };
    const queue = data.queue as string[];
    const progress = { ...((data.progress ?? {}) as Record<string, WorkItem>) };
    const now = Date.now();
    const busyUntil = deadlineAt + LEASE_GRACE_MS;
    const claimed: Array<[string, WorkItem]> = Object.entries(progress)
      .filter(([, item]) => item.busyUntil < now)
      .slice(0, SEO_ITEMS_PER_STEP)
      .map(([key, item]) => [key, { ...item, busyUntil }]);
    let cursor = Number(data.cursor || 0);
    while (claimed.length < SEO_ITEMS_PER_STEP && cursor < queue.length) {
      const origin: ChangeTrigger = data.origins?.[queue[cursor]] ?? (data.autopilotRunId ? "autopilot" : "seo-center");
      claimed.push([`i${cursor}`, { pageId: queue[cursor], path: queue[cursor], actions: [], busyUntil, origin }]);
      cursor += 1;
    }
    if (!claimed.length) {
      // Nichts mehr frei: fertig, sobald auch keine Seite mehr in Arbeit ist
      if (!Object.keys(progress).length && cursor >= queue.length) {
        transaction.update(reference, { status: "completed", finishedAt: now });
        return { status: "completed", items: claimed, mode: data.mode as SeoRunMode, forceAudit: false };
      }
      return { status: "running", items: claimed, mode: data.mode as SeoRunMode, forceAudit: false };
    }
    transaction.update(reference, {
      cursor,
      ...Object.fromEntries(claimed.map(([key, item]) => [`progress.${key}`, item])),
    });
    return { status: "running", items: claimed, mode: (data.mode === "apply" ? "apply" : "audit") as SeoRunMode, forceAudit: data.forceAudit === true };
  });
}


/** Analyse-Lauf: eine Seite vollständig analysieren. */
async function auditItem(ownerId: string, item: WorkItem, deadlineAt: number): Promise<StepOutcome> {
  try {
    const audit = await auditSeoPage(ownerId, item.pageId, deadlineAt);
    return { result: { pageId: item.pageId, path: audit.path, status: "audited", score: audit.report.score, rank: audit.ownRank, finishedAt: Date.now() } };
  } catch (error) {
    logStepError("audit", item, error);
    return retryOrFail(item, error, item.path);
  }
}

const ORIGIN_ACTORS: Partial<Record<ChangeTrigger, string>> = { autopilot: "SEO-Autopilot", "money-loop": "Money-Page-Automatik" };

const changeContext = (origin: ChangeTrigger = "seo-center"): ChangeContext => ({ trigger: origin, actor: ORIGIN_ACTORS[origin] ?? "SEO-Center", reason: "" });

/**
 * Umsetzungs-Lauf: je Schritt genau eine Aktion für die Seite
 * (Analyse → Title/Description → Umbau → Kontroll-Analyse), damit jeder
 * Schritt sicher in das 60-Sekunden-Limit passt.
 */
async function applyItem(ownerId: string, current: WorkItem, deadlineAt: number, forceAudit = false): Promise<StepOutcome> {
  const item: WorkItem = { ...current, actions: [...(current.actions ?? [])] };
  const finish = (result: Omit<RunResult, "pageId" | "path" | "finishedAt">): StepOutcome => ({
    result: { pageId: item.pageId, path: item.path, finishedAt: Date.now(), ...result },
  });
  const next = (message: string): StepOutcome => ({ item, message: `${item.path}: ${message}` });
  try {
    const pageSnapshot = await getAdminDatabase().collection(SEO_PAGE_COLLECTION).doc(item.pageId).get();
    if (!pageSnapshot.exists) return finish({ status: "skipped", detail: "Seite nicht mehr vorhanden" });
    const page = pageSnapshot.data() as SeoCenterPage;
    item.path = page.path;
    if (!page.editable) return finish({ status: "skipped", detail: "liegt im Code – nicht automatisch änderbar" });
    if (item.scoreBefore === undefined) item.scoreBefore = page.score;

    const stale = !page.lastAuditId || Date.now() - (page.lastAuditAt ?? 0) > AUDIT_MAX_AGE_MS;
    if ((stale || forceAudit) && !item.audited && !item.actions.length) {
      const audit = await auditSeoPage(ownerId, item.pageId, deadlineAt);
      item.audited = true;
      item.scoreBefore ??= audit.report.score;
      return next(`analysiert (Score ${audit.report.score})`);
    }
    const audit = await getSeoAudit(ownerId, page.lastAuditId!);

    if (!audit.metaAppliedAt && audit.report.recommendedTitle && audit.report.recommendedMetaDescription) {
      await applySeoMeta(ownerId, audit.id, undefined, changeContext(item.origin));
      item.actions.push("Title & Description");
      return next("Title & Description übernommen");
    }
    if (!audit.contentAppliedAt) {
      try {
        // Seite gegen die Top 5 umbauen: Blöcke überarbeiten, entfernen, neu anlegen
        const rewrite = await applySeoRewrite(ownerId, audit.id, Math.max(20_000, remainingApiTime(deadlineAt) - 4_000), changeContext(item.origin));
        const label = `${rewrite.updated} überarbeitet, ${rewrite.added} neu, ${rewrite.removed} entfernt`;
        item.actions.push(`Blöcke: ${label}`);
        return next(`Seite umgebaut (${label})`);
      } catch (error) {
        // z. B. Seite ohne Pagebuilder-Blöcke: Title/Description sind umgesetzt, Inhalte bleiben manuell
        item.actions.push(`Inhalte übersprungen (${errorText(error)})`);
        await getAdminDatabase().collection(SEO_AUDIT_COLLECTION).doc(audit.id).update({ contentAppliedAt: Date.now(), contentSkipped: errorText(error) });
        return next("Inhalte übersprungen");
      }
    }

    if (!item.actions.length) return finish({ status: "skipped", detail: "bereits umgesetzt", score: page.score ?? undefined });
    // Kontroll-Analyse misst den neuen Score (Grundlage für den 30-Tage-Verlauf)
    const check = await auditSeoPage(ownerId, item.pageId, deadlineAt);
    return finish({
      status: "applied",
      score: check.report.score,
      scoreBefore: item.scoreBefore ?? null,
      rank: check.ownRank,
      detail: `${item.actions.join(" · ")} → Score ${item.scoreBefore ?? "–"} → ${check.report.score}`,
    });
  } catch (error) {
    logStepError("apply", item, error);
    return retryOrFail(item, error, item.path);
  }
}

/**
 * Ein Worker-Schritt: reserviert bis zu SEO_ITEMS_PER_STEP Seiten, bearbeitet sie
 * parallel und speichert alles mit einem einzigen Schreibvorgang.
 * `idle` = gerade nichts frei (andere Worker arbeiten), kurz warten und erneut versuchen.
 */
export async function runSeoStep(ownerId: string, deadlineAt: number) {
  // Ohne DataForSEO würde jede Seite sofort scheitern und die Warteschlange verbrauchen –
  // der Lauf bleibt unangetastet für einen Server mit Zugang (z. B. lokal oder nach dem Eintragen in Vercel)
  // idle: Autopilot-Worker warten statt in einer schnellen Schleife erneut zu fragen
  if (!isDataForSeoConfigured()) return { pending: false, idle: true, message: dataForSeoUnavailableMessage() };
  const reference = seoRunReference(ownerId);
  const claim = await claimWork(reference, deadlineAt);
  if (claim.status !== "running") {
    return { pending: false, idle: false, message: claim.status === "completed" ? "Alle Seiten sind bearbeitet." : "Kein laufender Lauf." };
  }
  if (!claim.items.length) return { pending: true, idle: true, message: "Andere Worker bearbeiten die letzten Seiten …" };

  const outcomes = await Promise.all(
    claim.items.map(async ([key, item]) => ({
      key,
      outcome: claim.mode === "apply" ? await applyItem(ownerId, item, deadlineAt, claim.forceAudit) : await auditItem(ownerId, item, deadlineAt),
    })),
  );
  const results = outcomes.flatMap(({ outcome }) => ("result" in outcome ? [outcome.result] : []));
  const count = (status: RunResult["status"]) => results.filter((result) => result.status === status).length;
  await reference.update({
    ...Object.fromEntries(
      outcomes.map(({ key, outcome }) => [`progress.${key}`, "result" in outcome ? FieldValue.delete() : JSON.parse(JSON.stringify({ ...outcome.item, busyUntil: 0 }))]),
    ),
    ...(results.length
      ? {
          results: FieldValue.arrayUnion(...JSON.parse(JSON.stringify(results))),
          "stats.audited": FieldValue.increment(count("audited")),
          "stats.applied": FieldValue.increment(count("applied")),
          "stats.skipped": FieldValue.increment(count("skipped")),
          "stats.failed": FieldValue.increment(count("failed")),
        }
      : {}),
  });
  return {
    pending: true,
    idle: false,
    message: outcomes
      .map(({ outcome }) =>
        "result" in outcome
          ? `${outcome.result.path}: ${outcome.result.error ?? outcome.result.detail ?? (outcome.result.score !== undefined ? `Score ${outcome.result.score}` : outcome.result.status)}`
          : outcome.message,
      )
      .join(" · "),
  };
}

/** Rank-Tracking: Money Pages alle 3 Tage, übrige Seiten wöchentlich – älteste Prüfung zuerst. */
export async function runRankTracking(ownerId: string, deadlineAt: number, options: { moneyOnly?: boolean; ignoreInterval?: boolean } = {}) {
  if (!isDataForSeoConfigured()) return { checked: 0, message: dataForSeoUnavailableMessage() };
  const pages = (await listSeoPages(ownerId))
    .map((page) => ({ page, money: isMoneyPage(page) }))
    .filter(({ page, money }) => page.inSitemap && page.keyword && (money || !options.moneyOnly))
    .filter(({ page, money }) => options.ignoreInterval || Date.now() - (page.rankCheckedAt ?? 0) > (money ? MONEY_RANK_CHECK_INTERVAL_MS : RANK_CHECK_INTERVAL_MS))
    // Money Pages zuerst, dann die am längsten nicht geprüften
    .sort((left, right) => Number(right.money) - Number(left.money) || (left.page.rankCheckedAt ?? 0) - (right.page.rankCheckedAt ?? 0))
    .slice(0, RANK_CHECKS_PER_CALL)
    .map(({ page }) => page);
  let checked = 0;
  for (const page of pages) {
    if (deadlineAt - Date.now() < 10_000) break;
    try {
      await checkSeoPageRank(ownerId, page.id);
      checked += 1;
    } catch (error) {
      // Zugang abgelehnt oder Budget erreicht: restliche Prüfungen sparen
      if (error instanceof DataForSeoAuthError || error instanceof DataForSeoBudgetError) break;
      console.warn(`Rank check failed ${page.path}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return { checked };
}

/* ------------------------------------------------------------------ */
/* Gesamtanalyse                                                        */
/* ------------------------------------------------------------------ */

const normalizeKeyword = (keyword: string) => keyword.toLocaleLowerCase("de-DE").replace(/\s+/gu, " ").trim();

async function loadLatestAudits(pages: SeoCenterPage[]) {
  const ids = pages.flatMap((page) => (page.lastAuditId ? [page.lastAuditId] : []));
  const database = getAdminDatabase();
  const audits: SeoCenterAudit[] = [];
  for (let offset = 0; offset < ids.length; offset += 100) {
    const references = ids.slice(offset, offset + 100).map((id) => database.collection(SEO_AUDIT_COLLECTION).doc(id));
    const snapshots = references.length ? await database.getAll(...references) : [];
    snapshots.forEach((snapshot) => snapshot.exists && audits.push(snapshot.data() as SeoCenterAudit));
  }
  return audits;
}

const aiSummarySchema = z.object({
  summary: z.string().trim().min(20).max(2_500),
  priorities: z.array(z.string().trim().min(5).max(400)).min(3).max(8),
});

export async function buildSeoSiteSummary(ownerId: string): Promise<SeoSiteSummary> {
  const pages = (await listSeoPages(ownerId)).filter((page) => page.inSitemap);
  const audits = await loadLatestAudits(pages);
  const scored = pages.filter((page) => typeof page.score === "number");
  // Platzierung aus der Search Console, nur ohne Daten aus dem SERP-Test
  const withRankInfo = pages.filter((page) => page.gsc?.impressions || page.rankCheckedAt).map((page) => ({ page, position: googlePosition(page).value }));
  const placed = (min: number, max: number) => withRankInfo.filter(({ position }) => position !== null && position > min && position <= max);

  const competitorMap = new Map<string, { appearances: number; bestRank: number }>();
  for (const audit of audits) {
    for (const result of audit.serp) {
      if (result.isOwn || !result.domain) continue;
      const entry = competitorMap.get(result.domain) ?? { appearances: 0, bestRank: 99 };
      competitorMap.set(result.domain, { appearances: entry.appearances + 1, bestRank: Math.min(entry.bestRank, result.rank) });
    }
  }

  const byKeyword = new Map<string, string[]>();
  pages.forEach((page) => {
    const key = normalizeKeyword(page.keyword);
    if (key) byKeyword.set(key, [...(byKeyword.get(key) ?? []), page.path]);
  });
  const cannibalization = [
    ...[...byKeyword.entries()].filter(([, paths]) => paths.length > 1).map(([keyword, paths]) => ({ keyword, paths })),
    // Google zeigt für das Keyword eine andere eigene Seite als die vorgesehene
    ...audits.flatMap((audit) => {
      if (!audit.ownRankedUrl) return [];
      let rankedPath = "";
      try {
        rankedPath = decodeURI(new URL(audit.ownRankedUrl).pathname).replace(/\/+$/u, "") || "/";
      } catch {
        return [];
      }
      return rankedPath !== audit.path ? [{ keyword: audit.keyword, paths: [audit.path, `${rankedPath} (rankt stattdessen)`] }] : [];
    }),
  ].slice(0, 30);

  const issueAreas = new Map<string, number>();
  audits.forEach((audit) =>
    audit.report.issues.filter((issue) => !issue.appliedAt && issue.priority !== "niedrig").forEach((issue) =>
      issueAreas.set(issue.area, (issueAreas.get(issue.area) ?? 0) + 1),
    ),
  );
  const mapsAudits = audits.filter((audit) => audit.maps);
  const ownMapsEntries = mapsAudits.flatMap((audit) => audit.maps!.filter((entry) => entry.isOwn));
  const mapsProfile = mapsAudits.length ? await getOwnMapsProfile(ownerId).catch(() => null) : null;
  const pageById = new Map(pages.map((page) => [page.id, page]));
  // Diagnose je Ort; ältere Analysen ohne gespeicherte Diagnose werden nachträglich bewertet
  // Je Ort + Maps-Keyword nur die neueste Analyse (Stadtseite und Umzugsservice prüfen dieselbe Suche)
  const latestMapsAudits = [
    ...new Map(
      [...mapsAudits]
        .sort((left, right) => left.createdAt - right.createdAt)
        .map((audit) => [`${audit.locationName}|${audit.mapsKeyword ?? "Umzugsunternehmen"}`, audit] as const),
    ).values(),
  ];
  const diagnoses = latestMapsAudits.flatMap((audit) => {
    if (audit.mapsDiagnosis) return [{ audit, diagnosis: audit.mapsDiagnosis }];
    const page = pageById.get(audit.pageId);
    const [lat, lng] = (page?.locationCoordinate ?? "").split(",").map(Number);
    if (!mapsProfile || !Number.isFinite(lat) || !Number.isFinite(lng)) return [];
    const diagnosis = diagnoseMaps({
      keyword: audit.mapsKeyword ?? "Umzugsunternehmen",
      location: audit.locationName,
      center: { lat, lng },
      results: audit.maps!,
      ownRank: audit.ownMapsRank,
      profile: mapsProfile,
    });
    return [{ audit, diagnosis }];
  });
  const hidden = diagnoses.filter(({ diagnosis }) => !diagnosis.visible);
  const reasonCounts = new Map<SeoMapsFactor, number>();
  hidden.forEach(({ diagnosis }) =>
    new Set(diagnosis.reasons.map((reason) => reason.factor)).forEach((factor) => reasonCounts.set(factor, (reasonCounts.get(factor) ?? 0) + 1)),
  );
  const byDistance = MAPS_DISTANCE_BANDS.map((band, index) => {
    const lower = index ? MAPS_DISTANCE_BANDS[index - 1].max : 0;
    const inBand = diagnoses.filter(({ diagnosis }) => diagnosis.distanceKm >= lower && diagnosis.distanceKm < band.max);
    return { label: band.label, checked: inBand.length, visible: inBand.filter(({ diagnosis }) => diagnosis.visible).length };
  });

  const base: Omit<SeoSiteSummary, "aiSummary" | "priorities"> = {
    generatedAt: Date.now(),
    pages: pages.length,
    audited: audits.length,
    averageScore: scored.length ? Math.round(scored.reduce((sum, page) => sum + (page.score ?? 0), 0) / scored.length) : null,
    rankDistribution: {
      top3: placed(0, 3).length,
      top10: placed(3, 10).length,
      top30: placed(10, 30).length,
      notRanked: withRankInfo.filter(({ position }) => position === null || position > 30).length,
      unknown: pages.length - withRankInfo.length,
    },
    quickWins: placed(3, 10)
      .sort((left, right) => left.position! - right.position!)
      .slice(0, 20)
      .map(({ page, position }) => ({ pageId: page.id, path: page.path, keyword: page.keyword, rank: position!, score: page.score })),
    competitorDomains: [...competitorMap.entries()]
      .map(([domain, value]) => ({ domain, ...value }))
      .sort((left, right) => right.appearances - left.appearances)
      .slice(0, 15),
    cannibalization,
    mapsVisibility: {
      checked: latestMapsAudits.length,
      visible: latestMapsAudits.filter((audit) => audit.ownMapsRank !== null).length,
      avgOwnRating: mapsProfile?.rating ?? (ownMapsEntries.length ? ownMapsEntries[0].rating : null),
      ownReviews: mapsProfile?.reviews ?? (ownMapsEntries.length ? ownMapsEntries[0].reviews : null),
      profile: mapsProfile,
      byDistance,
      topReasons: [...reasonCounts.entries()].map(([factor, count]) => ({ factor, count })).sort((left, right) => right.count - left.count),
      // Nächstgelegene Orte zuerst – dort ist Sichtbarkeit am ehesten erreichbar
      notVisible: hidden
        .sort((left, right) => left.diagnosis.distanceKm - right.diagnosis.distanceKm)
        .slice(0, 40)
        .map(({ audit, diagnosis }) => ({
          pageId: audit.pageId,
          path: audit.path,
          location: `${audit.locationName} · ${diagnosis.keyword}`,
          distanceKm: diagnosis.distanceKm,
          reason: diagnosis.reasons[0]?.text ?? "Keine eindeutige Ursache – die Konkurrenz ist insgesamt stärker.",
        })),
    },
    topIssues: [...issueAreas.entries()].map(([area, count]) => ({ area, count })).sort((a, b) => b.count - a.count).slice(0, 10),
  };

  let ai = { summary: "Noch keine Analysen vorhanden – starte zuerst eine Analyse der Seiten.", priorities: [] as string[] };
  if (audits.length) {
    const response = await generateGeminiJson({
      temperature: 0.3,
      timeoutMs: 45_000,
      maxOutputTokens: 3_072,
      thinkingBudget: 0,
      systemInstruction: `Du bist Head of SEO für die Umzugshelden, ein regionales Umzugs- und Dienstleistungsunternehmen aus Olpe.
Fasse den Stand der gesamten Website für Local SEO verständlich zusammen (summary, 4–8 Sätze) und leite die wirkungsvollsten nächsten Schritte ab (priorities, 3–8 konkrete Maßnahmen, wichtigste zuerst).
Berücksichtige Rankings, Quick Wins (Position 4–10), dominante Konkurrenz (auch Verzeichnisse wie Gelbe Seiten/MapQuest/Yelp → dort Einträge pflegen), Kannibalisierung, Google-Maps-Sichtbarkeit (byDistance = Sichtbarkeit nach Entfernung zum Profil-Standort, topReasons = häufigste Ursachen; erkläre klar, warum wir nicht überall sichtbar sind, und empfiehl keine virtuellen Standorte), Bewertungen und die häufigsten offenen Probleme.
Erfinde keine Zahlen. Antworte ausschließlich als JSON: {"summary":string,"priorities":[string]}`,
      prompt: JSON.stringify({ ...base, mapsVisibility: { ...base.mapsVisibility, notVisible: base.mapsVisibility.notVisible?.slice(0, 10) } }),
    });
    ai = aiSummarySchema.parse(response);
  }
  const summary: SeoSiteSummary = { ...base, aiSummary: ai.summary, priorities: ai.priorities };
  await getAdminDatabase().collection(SITE_COLLECTION).doc(ownerId).set(JSON.parse(JSON.stringify(summary)));
  return summary;
}

export async function readSeoSiteSummary(ownerId: string): Promise<SeoSiteSummary | null> {
  const snapshot = await getAdminDatabase().collection(SITE_COLLECTION).doc(ownerId).get();
  return snapshot.exists ? (snapshot.data() as SeoSiteSummary) : null;
}

export async function updateSeoPageKeyword(ownerId: string, pageId: string, keyword: string, source: "manual" | "autopilot" = "manual") {
  const reference = getAdminDatabase().collection(SEO_PAGE_COLLECTION).doc(pageId);
  const snapshot = await reference.get();
  if (!snapshot.exists || snapshot.get("ownerId") !== ownerId) throw new Error("Seite nicht gefunden.");
  await reference.update({ keyword: keyword.trim(), keywordSource: source, updatedAt: Date.now() });
}
