"use server";

import { z } from "zod";
import { authorizeAdminIdToken } from "@/lib/adminApiAuth";
import { applySeoMeta, applySeoRewrite, undoSeoRewrite } from "@/lib/seoCenterApply";
import { auditSeoPage, checkSeoPageRank, getSeoAudit } from "@/lib/seoCenterAudit";
import { listSeoPages, SEO_PAGE_COLLECTION, syncSeoPagesFromSitemap } from "@/lib/seoCenterPages";
import { getSeoPagePerformance, getSeoPerformance } from "@/lib/seoCenterPerformance";
import { planSeoAutopilot, resumeSeoAutopilot, runSeoPlanItem, seoAutopilotReference, serializeSeoAutopilot, startSeoAutopilot, stopSeoAutopilot } from "@/lib/seoAutopilot";
import type { SeoAutopilotRun } from "@/types/seo/SeoAutopilot";
import {
  buildSeoSiteSummary,
  readSeoSiteSummary,
  serializeSeoRun,
  seoRunReference,
  enqueueSeoApply,
  startSeoRun,
  updateSeoPageKeyword,
} from "@/lib/seoCenterRun";
import { getAdminDatabase } from "@/lib/firebaseAdmin";
import { getSeoKeywordReport } from "@/lib/seoCenterKeywords";
import { readSeoKeywordResearch, refreshSeoKeywordResearch } from "@/lib/seoKeywordResearch";
import { createSeoLandingCampaignRecord } from "@/lib/seoLandingPageServer";
import { CITY_SERVICE_KEYS } from "@/types/city/CityServicePage";
import type { SeoKeywordResearch } from "@/types/seo/SeoKeywordResearch";
import { isMoneyPage } from "@/lib/seoIntent";
import { checkSeoMoneyRanks, improveSeoMoneyPage, trackSeoMoneyChanges, previewSeoMoneyCandidates, readSeoMoneyLoop, runSeoMoneyLoop, saveSeoMoneyLoopSettings, updateSeoMoneyChange } from "@/lib/seoMoneyLoop";
import type { MoneyCandidate } from "@/lib/seoMoneyLoopPlan";
import type { SeoMoneyLoopState } from "@/types/seo/SeoMoneyLoop";
import type {
  SeoCenterAudit,
  SeoCenterPage,
  SeoCenterRun,
  SeoKeywordReport,
  SeoPerformance,
  SeoSiteSummary,
} from "@/types/seo/SeoCenter";

const authSchema = z.object({ token: z.string().min(1), ownerId: z.string().trim().min(1).max(200) });
const pageTypes = ["home", "static", "blog", "stadt", "stadt-service", "seo-landing", "projekt"] as const;

type ActionResult<T> = { success: true; data: T } | { success: false; error: string };

async function authorize(input: z.infer<typeof authSchema>) {
  if (!(await authorizeAdminIdToken(input.token, input.ownerId))) throw new Error("Keine Berechtigung.");
}

function failure(error: unknown, fallback: string): { success: false; error: string } {
  if (error instanceof z.ZodError) return { success: false, error: error.issues[0]?.message ?? fallback };
  return { success: false, error: error instanceof Error ? error.message : fallback };
}

async function guarded<T>(input: unknown, schema: z.ZodTypeAny, fallback: string, run: (parsed: never) => Promise<T>): Promise<ActionResult<T>> {
  try {
    const parsed = schema.parse(input);
    await authorize(parsed);
    return { success: true, data: await run(parsed as never) };
  } catch (error) {
    return failure(error, fallback);
  }
}

export async function getSeoCenterOverview(
  input: z.infer<typeof authSchema>,
): Promise<ActionResult<{ pages: SeoCenterPage[]; run: SeoCenterRun | null; summary: SeoSiteSummary | null }>> {
  return guarded(input, authSchema, "Übersicht konnte nicht geladen werden.", async (parsed: z.infer<typeof authSchema>) => {
    const [pages, run, summary] = await Promise.all([
      listSeoPages(parsed.ownerId),
      seoRunReference(parsed.ownerId).get(),
      readSeoSiteSummary(parsed.ownerId),
    ]);
    return { pages, run: run.exists ? serializeSeoRun(run.data()!) : null, summary };
  });
}

export async function syncSeoSitemap(input: z.infer<typeof authSchema>) {
  return guarded(input, authSchema, "Sitemap konnte nicht gelesen werden.", (parsed: z.infer<typeof authSchema>) =>
    syncSeoPagesFromSitemap(parsed.ownerId),
  );
}

const startSchema = authSchema.extend({
  pageType: z.enum([...pageTypes, "all"]),
  onlyUnaudited: z.boolean(),
});

/** Kein neuer Lauf, solange ein Lauf oder der Autopilot arbeitet (er würde überschrieben). */
async function assertNoActiveRun(ownerId: string) {
  const [run, autopilot] = await Promise.all([seoRunReference(ownerId).get(), seoAutopilotReference(ownerId).get()]);
  if (autopilot.get("status") === "running") throw new Error("Der Autopilot läuft – bitte erst stoppen.");
  if (run.get("status") === "running") throw new Error("Es läuft bereits ein Lauf – bitte erst pausieren oder abwarten.");
}

/** Startet die Analyse für einen Seitentyp (optional nur noch nicht analysierte Seiten). */
export async function startSeoAnalysis(input: z.infer<typeof startSchema>): Promise<ActionResult<number>> {
  return guarded(input, startSchema, "Analyse konnte nicht gestartet werden.", async (parsed: z.infer<typeof startSchema>) => {
    const pages = (await listSeoPages(parsed.ownerId)).filter(
      (page) =>
        page.inSitemap &&
        page.keyword &&
        (parsed.pageType === "all" || page.pageType === parsed.pageType) &&
        (!parsed.onlyUnaudited || !page.lastAuditId),
    );
    if (!pages.length) throw new Error("Keine passenden Seiten gefunden.");
    await assertNoActiveRun(parsed.ownerId);
    // Money Pages zuerst analysieren
    await startSeoRun(parsed.ownerId, [...pages].sort((left, right) => Number(isMoneyPage(right)) - Number(isMoneyPage(left))).map((page) => page.id));
    return pages.length;
  });
}

const applyRunSchema = authSchema.extend({
  pageIds: z.array(z.string().trim().min(1).max(100)).min(1, "Bitte mindestens eine Seite auswählen.").max(2_000),
  /** Jede Seite neu analysieren – auch wenn die letzte Analyse schon umgesetzt ist. */
  forceAudit: z.boolean().optional(),
});

/** Analysiert die ausgewählten Seiten und setzt die KI-Vorschläge automatisch um. */
export async function startSeoApply(input: z.infer<typeof applyRunSchema>): Promise<ActionResult<number>> {
  return guarded(input, applyRunSchema, "Umsetzung konnte nicht gestartet werden.", async (parsed: z.infer<typeof applyRunSchema>) => {
    const wanted = new Set(parsed.pageIds);
    const pages = (await listSeoPages(parsed.ownerId)).filter((page) => wanted.has(page.id) && page.inSitemap && page.keyword && page.editable);
    if (!pages.length) throw new Error("Keine automatisch änderbaren Seiten ausgewählt.");
    if ((await seoAutopilotReference(parsed.ownerId).get()).get("status") === "running") throw new Error("Der Autopilot läuft – bitte erst stoppen.");
    // Läuft schon eine Umsetzung, werden die Seiten hinten angehängt
    const { added } = await enqueueSeoApply(
      parsed.ownerId,
      [...pages].sort((left, right) => Number(isMoneyPage(right)) - Number(isMoneyPage(left))).map((page) => page.id),
      { forceAudit: parsed.forceAudit },
    );
    // Money Pages bekommen Ausgangswerte für die Erfolgskontrolle der Money-Page-Automatik
    if (added) await trackSeoMoneyChanges(parsed.ownerId, pages, "im Seiten-Tab zur Verbesserung ausgewählt");
    return added;
  });
}

const performanceSchema = authSchema.extend({ force: z.boolean().optional() });

/** 30-Tage-Verlauf der gesamten Website (Search Console + Plattform-Score). */
export async function getSeoPerformanceAction(input: z.infer<typeof performanceSchema>): Promise<ActionResult<SeoPerformance>> {
  return guarded(input, performanceSchema, "Performance konnte nicht geladen werden.", (parsed: z.infer<typeof performanceSchema>) =>
    getSeoPerformance(parsed.ownerId, { force: parsed.force }),
  );
}

export async function getSeoKeywordsAction(input: z.infer<typeof performanceSchema>): Promise<ActionResult<SeoKeywordReport>> {
  return guarded(input, performanceSchema, "Keywords konnten nicht geladen werden.", (parsed: z.infer<typeof performanceSchema>) =>
    getSeoKeywordReport(parsed.ownerId, { force: parsed.force }),
  );
}

/** Gespeicherte Keyword-Recherche (Suchvolumen je Leistung und Ort). */
export async function getSeoKeywordResearchAction(input: z.infer<typeof authSchema>): Promise<ActionResult<SeoKeywordResearch | null>> {
  return guarded(input, authSchema, "Keyword-Recherche konnte nicht geladen werden.", (parsed: z.infer<typeof authSchema>) => readSeoKeywordResearch(parsed.ownerId));
}

/** Recherche neu ausführen: Suchvolumen aller Leistungen × Orte plus neue Ideen (ca. 0,30–0,40 $ DataForSEO). */
export async function refreshSeoKeywordResearchAction(input: z.infer<typeof authSchema>): Promise<ActionResult<SeoKeywordResearch>> {
  return guarded(input, authSchema, "Keyword-Recherche fehlgeschlagen.", (parsed: z.infer<typeof authSchema>) => refreshSeoKeywordResearch(parsed.ownerId));
}

const landingTopicSchema = authSchema.extend({
  /** Admin-Konto (URL), unter dem der Landingpage-Admin Kampagnen führt und freigibt. */
  accountId: z.string().trim().min(1).max(200),
  keyword: z.string().trim().min(3).max(80),
  serviceKey: z.enum(CITY_SERVICE_KEYS),
});

/** Neues Thema aus der Recherche: Landingpage-Kampagne für alle Orte anlegen (Seiten werden erst nach Freigabe veröffentlicht). */
export async function createSeoLandingTopicAction(input: z.infer<typeof landingTopicSchema>): Promise<ActionResult<{ keyword: string; cityCount: number }>> {
  return guarded(input, landingTopicSchema, "Landingpages konnten nicht angelegt werden.", async (parsed: z.infer<typeof landingTopicSchema>) => {
    if (!(await authorizeAdminIdToken(parsed.token, parsed.accountId))) throw new Error("Keine Berechtigung für dieses Konto.");
    const campaign = await createSeoLandingCampaignRecord(parsed.accountId, parsed.keyword, parsed.serviceKey);
    return { keyword: campaign.keyword, cityCount: campaign.cityCount };
  });
}

export async function setSeoRunRunning(input: z.infer<typeof authSchema> & { running: boolean }) {
  return guarded(input, authSchema.extend({ running: z.boolean() }), "Status konnte nicht geändert werden.", async (parsed: z.infer<typeof authSchema> & { running: boolean }) => {
    const reference = seoRunReference(parsed.ownerId);
    const snapshot = await reference.get();
    if (!snapshot.exists || snapshot.get("status") === "completed") throw new Error("Kein offener Lauf vorhanden.");
    await reference.update({ status: parsed.running ? "running" : "stopped" });
    return null;
  });
}

const keywordSchema = authSchema.extend({
  pageId: z.string().trim().min(1).max(100),
  keyword: z.string().trim().min(2, "Bitte ein Keyword eingeben.").max(100),
});

export async function setSeoPageKeyword(input: z.infer<typeof keywordSchema>) {
  return guarded(input, keywordSchema, "Keyword konnte nicht gespeichert werden.", async (parsed: z.infer<typeof keywordSchema>) => {
    await updateSeoPageKeyword(parsed.ownerId, parsed.pageId, parsed.keyword);
    return null;
  });
}

const pageSchema = authSchema.extend({ pageId: z.string().trim().min(1).max(100) });

export async function getSeoPageDetail(
  input: z.infer<typeof pageSchema>,
): Promise<ActionResult<{ page: SeoCenterPage; audit: SeoCenterAudit | null }>> {
  return guarded(input, pageSchema, "Seite konnte nicht geladen werden.", async (parsed: z.infer<typeof pageSchema>) => {
    const snapshot = await getAdminDatabase().collection(SEO_PAGE_COLLECTION).doc(parsed.pageId).get();
    if (!snapshot.exists || snapshot.get("ownerId") !== parsed.ownerId) throw new Error("Seite nicht gefunden.");
    const page = snapshot.data() as SeoCenterPage;
    return { page, audit: page.lastAuditId ? await getSeoAudit(parsed.ownerId, page.lastAuditId) : null };
  });
}

/** 30-Tage-Verlauf einer einzelnen Seite. */
export async function getSeoPagePerformanceAction(input: z.infer<typeof pageSchema>): Promise<ActionResult<SeoPerformance>> {
  return guarded(input, pageSchema, "Performance konnte nicht geladen werden.", async (parsed: z.infer<typeof pageSchema>) => {
    const snapshot = await getAdminDatabase().collection(SEO_PAGE_COLLECTION).doc(parsed.pageId).get();
    if (!snapshot.exists || snapshot.get("ownerId") !== parsed.ownerId) throw new Error("Seite nicht gefunden.");
    return getSeoPagePerformance(parsed.ownerId, snapshot.data() as SeoCenterPage);
  });
}

/** Analysiert eine einzelne Seite sofort. */
/** Google-Position einer Seite sofort prüfen (DataForSEO, ein Abruf). */
export async function checkSeoPageRankAction(input: z.infer<typeof pageSchema>): Promise<ActionResult<number | null>> {
  return guarded(input, pageSchema, "Ranking konnte nicht geprüft werden.", async (parsed: z.infer<typeof pageSchema>) =>
    (await checkSeoPageRank(parsed.ownerId, parsed.pageId)).rank,
  );
}

export async function auditSeoPageNow(input: z.infer<typeof pageSchema>) {
  return guarded(input, pageSchema, "Analyse fehlgeschlagen.", async (parsed: z.infer<typeof pageSchema>) =>
    auditSeoPage(parsed.ownerId, parsed.pageId, Date.now() + 110_000),
  );
}

const applySchema = authSchema.extend({
  auditId: z.string().trim().min(1).max(100),
  title: z.string().trim().max(70).optional(),
  description: z.string().trim().max(170).optional(),
});

export async function applySeoMetaAction(input: z.infer<typeof applySchema>) {
  return guarded(input, applySchema, "Meta-Daten konnten nicht übernommen werden.", (parsed: z.infer<typeof applySchema>) =>
    applySeoMeta(
      parsed.ownerId,
      parsed.auditId,
      parsed.title && parsed.description ? { title: parsed.title, description: parsed.description } : undefined,
    ),
  );
}

/** Baut die Seite anhand der Wettbewerbsanalyse um (Blöcke überarbeiten, entfernen, ergänzen). */
export async function applySeoRewriteAction(input: z.infer<typeof applySchema>) {
  return guarded(input, applySchema, "Seite konnte nicht umgebaut werden.", (parsed: z.infer<typeof applySchema>) =>
    applySeoRewrite(parsed.ownerId, parsed.auditId),
  );
}

export async function undoSeoRewriteAction(input: z.infer<typeof applySchema>) {
  return guarded(input, applySchema, "Rückgängig machen fehlgeschlagen.", (parsed: z.infer<typeof applySchema>) =>
    undoSeoRewrite(parsed.ownerId, parsed.auditId),
  );
}

export async function refreshSeoSiteSummary(input: z.infer<typeof authSchema>) {
  return guarded(input, authSchema, "Gesamtanalyse fehlgeschlagen.", (parsed: z.infer<typeof authSchema>) =>
    buildSeoSiteSummary(parsed.ownerId),
  );
}


/* ------------------------------------------------------------------ */
/* SEO-Autopilot                                                        */
/* ------------------------------------------------------------------ */

const autopilotSettingsSchema = z.object({
  maxOptimize: z.number().int().min(0).max(300),
  maxNewArticles: z.number().int().min(0).max(20),
  autoPublish: z.boolean(),
  weekly: z.boolean(),
});

export async function getSeoAutopilotAction(input: z.infer<typeof authSchema>): Promise<ActionResult<SeoAutopilotRun | null>> {
  return guarded(input, authSchema, "Autopilot konnte nicht geladen werden.", async (parsed: z.infer<typeof authSchema>) => {
    const snapshot = await seoAutopilotReference(parsed.ownerId).get();
    return snapshot.exists ? serializeSeoAutopilot(snapshot.data()!) : null;
  });
}

const startAutopilotSchema = authSchema.extend({ settings: autopilotSettingsSchema });

/** Startet den vollautomatischen Modus (Kannibalisierung, Optimierung, neue Inhalte). */
export async function startSeoAutopilotAction(input: z.infer<typeof startAutopilotSchema>) {
  return guarded(input, startAutopilotSchema, "Autopilot konnte nicht gestartet werden.", async (parsed: z.infer<typeof startAutopilotSchema>) => {
    await startSeoAutopilot(parsed.ownerId, parsed.settings);
    return null;
  });
}

/** Nur den Plan erstellen (keine Änderungen); die Punkte werden danach einzeln angestoßen. */
export async function planSeoAutopilotAction(input: z.infer<typeof startAutopilotSchema>) {
  return guarded(input, startAutopilotSchema, "Plan konnte nicht erstellt werden.", async (parsed: z.infer<typeof startAutopilotSchema>) => {
    await planSeoAutopilot(parsed.ownerId, parsed.settings);
    return null;
  });
}

const planItemSchema = authSchema.extend({ kind: z.enum(["cannibal", "improve", "gap"]), key: z.string().trim().min(1).max(500) });

/** Einen Punkt des Plans von Hand umsetzen. */
export async function runSeoPlanItemAction(input: z.infer<typeof planItemSchema>): Promise<ActionResult<{ message: string; queued: boolean }>> {
  return guarded(input, planItemSchema, "Aktion fehlgeschlagen.", (parsed: z.infer<typeof planItemSchema>) =>
    runSeoPlanItem(parsed.ownerId, { kind: parsed.kind, key: parsed.key }),
  );
}

export async function resumeSeoAutopilotAction(input: z.infer<typeof authSchema>) {
  return guarded(input, authSchema, "Autopilot konnte nicht fortgesetzt werden.", async (parsed: z.infer<typeof authSchema>) => {
    await resumeSeoAutopilot(parsed.ownerId);
    return null;
  });
}

export async function stopSeoAutopilotAction(input: z.infer<typeof authSchema>) {
  return guarded(input, authSchema, "Autopilot konnte nicht gestoppt werden.", async (parsed: z.infer<typeof authSchema>) => {
    await stopSeoAutopilot(parsed.ownerId);
    return null;
  });
}

/* Money-Page-Automatik */

const moneyLoopSettingsSchema = authSchema.extend({
  settings: z.object({
    enabled: z.boolean(),
    maxPerDay: z.number().int().min(1).max(10),
    evaluateAfterDays: z.number().int().min(14).max(90),
    autoRevert: z.boolean(),
  }),
});

export async function getSeoMoneyLoopAction(input: z.infer<typeof authSchema>): Promise<ActionResult<SeoMoneyLoopState>> {
  return guarded(input, authSchema, "Money-Page-Automatik konnte nicht geladen werden.", (parsed: z.infer<typeof authSchema>) => readSeoMoneyLoop(parsed.ownerId));
}

export async function saveSeoMoneyLoopSettingsAction(input: z.infer<typeof moneyLoopSettingsSchema>): Promise<ActionResult<SeoMoneyLoopState>> {
  return guarded(input, moneyLoopSettingsSchema, "Einstellungen konnten nicht gespeichert werden.", (parsed: z.infer<typeof moneyLoopSettingsSchema>) =>
    saveSeoMoneyLoopSettings(parsed.ownerId, parsed.settings),
  );
}

/** Tageslauf sofort ausführen (Search Console abfragen, bewerten, Seiten auswählen und Umsetzung starten). */
export async function runSeoMoneyLoopNowAction(input: z.infer<typeof authSchema>): Promise<ActionResult<SeoMoneyLoopState>> {
  return guarded(input, authSchema, "Money-Page-Automatik konnte nicht gestartet werden.", async (parsed: z.infer<typeof authSchema>) => {
    await runSeoMoneyLoop(parsed.ownerId, { force: true });
    return readSeoMoneyLoop(parsed.ownerId);
  });
}

export async function previewSeoMoneyCandidatesAction(input: z.infer<typeof authSchema>): Promise<ActionResult<MoneyCandidate[]>> {
  return guarded(input, authSchema, "Vorschau konnte nicht geladen werden.", (parsed: z.infer<typeof authSchema>) => previewSeoMoneyCandidates(parsed.ownerId));
}

const moneyPageSchema = authSchema.extend({ pageId: z.string().trim().min(1).max(100), reason: z.string().trim().max(300).optional() });

export async function improveSeoMoneyPageAction(input: z.infer<typeof moneyPageSchema>): Promise<ActionResult<SeoMoneyLoopState>> {
  return guarded(input, moneyPageSchema, "Seite konnte nicht eingereiht werden.", (parsed: z.infer<typeof moneyPageSchema>) =>
    improveSeoMoneyPage(parsed.ownerId, parsed.pageId, parsed.reason || undefined),
  );
}

const moneyChangeSchema = authSchema.extend({ pageId: z.string().trim().min(1).max(100), startedAt: z.number().int().positive(), action: z.enum(["evaluate", "revert"]) });

export async function updateSeoMoneyChangeAction(input: z.infer<typeof moneyChangeSchema>): Promise<ActionResult<SeoMoneyLoopState>> {
  return guarded(input, moneyChangeSchema, "Änderung konnte nicht bearbeitet werden.", (parsed: z.infer<typeof moneyChangeSchema>) =>
    updateSeoMoneyChange(parsed.ownerId, { pageId: parsed.pageId, startedAt: parsed.startedAt }, parsed.action),
  );
}

/** Rankings der Money Pages sofort prüfen (bis zu 8 je Aufruf). */
export async function checkSeoMoneyRanksAction(input: z.infer<typeof authSchema>): Promise<ActionResult<number>> {
  return guarded(input, authSchema, "Rankings konnten nicht geprüft werden.", async (parsed: z.infer<typeof authSchema>) =>
    (await checkSeoMoneyRanks(parsed.ownerId, Date.now() + 55_000)).checked,
  );
}

