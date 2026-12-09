import "server-only";

import { randomUUID } from "node:crypto";
import { FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
import { POST as runBlogGeneration } from "@/app/api/admin/generate-blog/route";
import { decideBlogProposal } from "@/lib/blogProposalDecision";
import { BLOG_PROPOSAL_COLLECTION, BLOG_WORKFLOW_COLLECTION, queueKeywordBlogWorkflow, queueOpenBlogWorkflow } from "@/lib/blogWorkflowPlanning";
import { getAdminDatabase } from "@/lib/firebaseAdmin";
import { generateGeminiJson } from "@/lib/gemini";
import { generationSiteUrl } from "@/lib/generationPagePolicy";
import { acquireRunLock } from "@/lib/runLock";
import { findCannibalization, findContentGaps, findImprovements, keywordCovers, type QueryPageRow } from "@/lib/seoAutopilotPlan";
import { listSeoPages } from "@/lib/seoCenterPages";
import { getSeoPerformance } from "@/lib/seoCenterPerformance";
import { buildSeoSiteSummary, runSeoStep, seoRunReference, serializeSeoRun, startSeoRun, updateSeoPageKeyword } from "@/lib/seoCenterRun";
import { lastDays, querySearchAnalytics } from "@/lib/searchConsole";
import { cities } from "@/statics/Lists";
import { CITY_SERVICE_KEYS, type CityServiceKey } from "@/types/city/CityServicePage";
import type {
  SeoAutopilotLogEntry,
  SeoAutopilotPhase,
  SeoAutopilotPlan,
  SeoAutopilotRun,
  SeoAutopilotSettings,
  SeoCannibalGroup,
  SeoContentGap,
} from "@/types/seo/SeoAutopilot";
import type { SeoCenterPage } from "@/types/seo/SeoCenter";
import { slugify } from "@/utils/slugify";

const AUTOPILOT_COLLECTION = "seoAutopilot";
/** Blog-Erstellung läuft über mehrere Schritte (Recherche, n8n, Prüfung); danach geht es ohne sie weiter. */
const CONTENT_PHASE_MAX_MS = 75 * 60 * 1_000;
const WORKFLOW_LEASE_MS = 70_000;
const WORKFLOW_MAX_FAILURES = 4;

export function seoAutopilotReference(ownerId: string) {
  return getAdminDatabase().collection(AUTOPILOT_COLLECTION).doc(ownerId);
}

export function serializeSeoAutopilot(data: FirebaseFirestore.DocumentData): SeoAutopilotRun {
  return {
    runId: String(data.runId),
    status: data.status,
    phase: data.phase,
    settings: data.settings,
    plan: data.plan ?? null,
    log: Array.isArray(data.log) ? [...data.log].sort((left, right) => right.at - left.at).slice(0, 150) : [],
    stats: { keywordsChanged: 0, optimized: 0, articlesQueued: 0, articlesPublished: 0, ...data.stats },
    progress: data.progress ?? null,
    lastError: data.lastError ?? null,
    startedAt: Number(data.startedAt || 0),
    finishedAt: data.finishedAt ? Number(data.finishedAt) : null,
  };
}

function entry(phase: SeoAutopilotPhase, kind: SeoAutopilotLogEntry["kind"], text: string, extra: Partial<SeoAutopilotLogEntry> = {}): SeoAutopilotLogEntry {
  // at leicht versetzt, damit gleichzeitige Einträge im Array eindeutig bleiben
  return JSON.parse(JSON.stringify({ at: Date.now() + Math.random(), phase, kind, text, ...extra }));
}

export async function startSeoAutopilot(ownerId: string, settings: SeoAutopilotSettings) {
  const reference = seoAutopilotReference(ownerId);
  const [current, seoRun] = await Promise.all([reference.get(), seoRunReference(ownerId).get()]);
  if (current.get("status") === "running") throw new Error("Der Autopilot läuft bereits.");
  if (seoRun.get("status") === "running" && !seoRun.get("autopilotRunId")) {
    throw new Error("Es läuft gerade eine Analyse oder Umsetzung – bitte erst abwarten oder pausieren.");
  }
  const now = Date.now();
  await reference.set({
    ownerId,
    runId: randomUUID(),
    status: "running",
    phase: "plan",
    settings,
    plan: null,
    log: [entry("plan", "info", "Autopilot gestartet.")],
    stats: { keywordsChanged: 0, optimized: 0, articlesQueued: 0, articlesPublished: 0 },
    progress: null,
    lastError: null,
    lockedUntil: 0,
    startedAt: now,
    finishedAt: null,
  });
}

export async function stopSeoAutopilot(ownerId: string) {
  const reference = seoAutopilotReference(ownerId);
  const snapshot = await reference.get();
  if (snapshot.get("status") !== "running") return;
  await reference.update({ status: "stopped", finishedAt: Date.now(), log: FieldValue.arrayUnion(entry(snapshot.get("phase"), "warning", "Autopilot gestoppt.")) });
  const seoRun = seoRunReference(ownerId);
  const run = await seoRun.get();
  if (run.get("autopilotRunId") === snapshot.get("runId") && run.get("status") === "running") await seoRun.update({ status: "stopped" });
}

/* ------------------------------------------------------------------ */
/* Phase 1: Plan                                                        */
/* ------------------------------------------------------------------ */

/** Flaches Antwortformat (eine Zeile je Gruppe bzw. Änderung) – verschachteltes JSON bricht bei Gemini häufiger. */
const cannibalDecisionSchema = z.object({
  rows: z.array(
    z.object({
      query: z.string(),
      real: z.boolean(),
      primaryPath: z.string(),
      note: z.string().max(500).catch(""),
      changePath: z.string().catch(""),
      newKeyword: z.string().trim().max(80).catch(""),
      reason: z.string().max(300).catch(""),
    }),
  ),
});

/** Gemini-JSON mit einem zweiten Versuch; null, wenn beide scheitern (der Autopilot läuft dann ohne diesen Teil weiter). */
async function geminiWithRetry<T extends z.ZodTypeAny>(schema: T, request: Parameters<typeof generateGeminiJson>[0]): Promise<z.infer<T> | null> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const parsed = schema.safeParse(await generateGeminiJson(request));
      if (parsed.success) return parsed.data;
    } catch (error) {
      console.warn("Autopilot: Gemini-Antwort unbrauchbar", attempt + 1, error instanceof Error ? error.message : error);
    }
  }
  return null;
}

const CITY_SLUGS = cities.map((city) => ({ city, slug: slugify(city) }));

/** Seiten der Gruppe (inkl. targetPath), die zum Ort in der Suchanfrage gehören. */
function localPathsFor(group: SeoCannibalGroup) {
  const query = slugify(group.query);
  const city = CITY_SLUGS.filter(({ slug }) => slug.length > 2 && new RegExp(`(?:^|-)${slug}(?:-|$)`, "u").test(query)).sort((left, right) => right.slug.length - left.slug.length)[0];
  if (!city) return [];
  const candidates = [...group.pages.map((entry) => entry.path), ...(group.targetPath ? [group.targetPath] : [])];
  return candidates.filter((path) => path.split("/").filter(Boolean).some((segment) => slugify(decodeURIComponent(segment)) === city.slug));
}

/** KI entscheidet je Gruppe: echter Konflikt? Welche Seite behält das Keyword, welche bekommt ein eigenes? */
async function decideCannibalization(groups: SeoCannibalGroup[], pages: SeoCenterPage[]) {
  if (!groups.length) return groups;
  const byPath = new Map(pages.map((page) => [page.path, page]));
  const parsed = await geminiWithRetry(cannibalDecisionSchema, {
    temperature: 0.2,
    timeoutMs: 45_000,
    maxOutputTokens: 6_144,
    thinkingBudget: 0,
    systemInstruction: `Du bist SEO-Stratege der Umzugshelden (regional: Umzug, Entrümpelung, Anstricharbeiten, Möbelmontage, Seniorenumzug).
Für jede Suchanfrage bekommen mehrere unserer Seiten Impressionen. Entscheide je Gruppe:
- real: echte Kannibalisierung? NEIN, wenn die Seiten erkennbar verschiedene Orte oder Themen bedienen (z. B. Sperrmüll-Ratgeber für Siegen und für Lennestadt) – dann real=false und changes=[].
- primaryPath: die Seite, die das Thema am besten bedient und das Keyword behalten soll (meist die mit der passendsten Suchintention, bei lokalen Anfragen die Stadt-/Leistungsseite des Ortes; bei Gleichstand die mit mehr Klicks/Impressionen bzw. besserer Position). Gibt es targetPath (eine Seite, die genau für diese Anfrage gebaut ist, aber noch nicht rankt) und passt sie besser, wähle sie – dann gehören alle Seiten der Gruppe zu den changes.
- changes: nur für die übrigen Seiten mit editable=true: ein neues, klar abgegrenztes Ziel-Keyword, das zum Inhalt und Seitentyp passt (Stadtseite /stadt/<ort> = übergreifend „Umzug und Entrümpelung <Ort>“, Leistungsseite /stadt/<ort>/<leistung> = die Leistung im Ort, Blog = informationsorientiertes Long-Tail-Keyword). Nie die Startseite „/“ ändern. Das neue Keyword darf nicht dem eines anderen Seiten-Keywords entsprechen.
- note: ein Satz Begründung.
Format: eine Zeile je Änderung (changePath, newKeyword, reason); hat eine Gruppe keine Änderung, genau eine Zeile mit changePath "" und newKeyword "". query, real, primaryPath und note in jeder Zeile der Gruppe wiederholen.
Antworte ausschließlich als JSON: {"rows":[{"query":string,"real":boolean,"primaryPath":string,"note":string,"changePath":string,"newKeyword":string,"reason":string}]}`,
    prompt: JSON.stringify(
      groups.map((group) => ({
        query: group.query,
        impressions: group.impressions,
        targetPath: group.targetPath ? { path: group.targetPath, keyword: byPath.get(group.targetPath)?.keyword ?? "" } : null,
        pages: group.pages.map((entry) => {
          const page = byPath.get(entry.path);
          return { path: entry.path, type: page?.pageType ?? "unbekannt", keyword: page?.keyword ?? "", editable: Boolean(page?.editable), impressions: entry.impressions, clicks: entry.clicks, position: entry.position };
        }),
      })),
    ),
  });
  if (!parsed) return groups;
  const usedKeywords = new Set(pages.map((page) => page.keyword.toLocaleLowerCase("de-DE").trim()));
  // Jede Seite bekommt pro Lauf höchstens ein neues Keyword (sonst überschreiben sich Gruppen gegenseitig)
  const changedPages = new Set<string>();
  return groups.map((group) => {
    const rows = parsed.rows.filter((row) => row.query === group.query);
    const decision = rows[0];
    const validPrimary = group.pages.some((entry) => entry.path === decision?.primaryPath) || decision?.primaryPath === group.targetPath;
    if (!decision || !validPrimary) return group;
    // Lokale Anfrage („entrümpelung olpe“): Gibt es eine Seite des Ortes, muss sie das Thema behalten
    const local = localPathsFor(group);
    if (decision.real && local.length && !local.includes(decision.primaryPath)) {
      return { ...group, decision: { real: true, primaryPath: decision.primaryPath, note: `Nicht umgesetzt: ${decision.primaryPath} ist keine Seite für den Ort der Anfrage (${local.join(", ")}).`, changes: [] } };
    }
    const changes = decision.real
      ? rows.flatMap((change) => {
          if (!change.changePath || change.newKeyword.length < 3) return [];
          const page = byPath.get(change.changePath);
          const keyword = change.newKeyword.trim();
          // Nur echte Seiten der Gruppe, änderbar, nicht primär, Keyword noch frei
          if (!page?.editable || page.path === "/" || change.changePath === decision.primaryPath) return [];
          if (!group.pages.some((entry) => entry.path === change.changePath) || usedKeywords.has(keyword.toLocaleLowerCase("de-DE"))) return [];
          // Die Ortsseite einer lokalen Anfrage verliert ihr Thema nie an eine überregionale Seite
          if (changedPages.has(page.id) || local.includes(page.path)) return [];
          changedPages.add(page.id);
          usedKeywords.add(keyword.toLocaleLowerCase("de-DE"));
          return [{ pageId: page.id, path: page.path, oldKeyword: page.keyword, newKeyword: keyword, reason: change.reason }];
        })
      : [];
    return { ...group, decision: { real: decision.real, primaryPath: decision.primaryPath, note: decision.note, changes } };
  });
}

const gapDecisionSchema = z.object({
  gaps: z.array(
    z.object({
      query: z.string(),
      decision: z.enum(["blog", "existing", "skip"]),
      keyword: z.string().trim().max(90).catch(""),
      serviceKey: z.enum(CITY_SERVICE_KEYS).catch("umzugsservice"),
      cityName: z.string().trim().max(60).catch(""),
      titleIdea: z.string().trim().max(200).catch(""),
      searchIntent: z.string().trim().max(500).catch(""),
      supportingKeywords: z.array(z.string().trim().max(80)).catch([]),
      existingPath: z.string().trim().max(300).catch(""),
      note: z.string().max(300).catch(""),
    }),
  ),
});

/** KI prüft Content-Lücken: neuer Ratgeber, bestehende Seite stärken oder ignorieren. */
async function decideContentGaps(gaps: SeoContentGap[], pages: SeoCenterPage[], maxBlogs: number) {
  if (!gaps.length) return { gaps, blogs: [] as Array<z.infer<typeof gapDecisionSchema>["gaps"][number]>, existing: [] as string[] };
  const parsed = await geminiWithRetry(gapDecisionSchema, {
    temperature: 0.3,
    timeoutMs: 40_000,
    maxOutputTokens: 4_096,
    thinkingBudget: 0,
    systemInstruction: `Du planst Inhalte für die Umzugshelden (regional im Sauerland/Siegerland: Umzug, Entrümpelung, Anstricharbeiten – kein Malerbetrieb –, Möbelmontage, Seniorenumzug).
Für jede Suchanfrage (wir bekommen Impressionen, ranken aber schlecht) entscheide:
- "blog": informationsorientierte Anfrage (Ratgeber, Kosten, Anmeldung, Öffnungszeiten, Tipps), passend zu unseren Leistungen → neuer Ratgeber. keyword = sauberes Hauptkeyword (Deutsch, natürliche Schreibweise), serviceKey, cityName (Ort aus der Anfrage oder ""), titleIdea, searchIntent, supportingKeywords (5–15).
- "existing": transaktionale Anfrage, die eine bestehende Seite bedienen sollte → existingPath aus pages wählen.
- "skip": irrelevant, Markenname einer anderen Firma, unpassende Leistung oder unsinnige Anfrage.
Höchstens ${maxBlogs} Mal "blog", die mit dem größten Nutzen für Anfragen zuerst.
Antworte ausschließlich als JSON: {"gaps":[{"query":string,"decision":"blog"|"existing"|"skip","keyword":string,"serviceKey":string,"cityName":string,"titleIdea":string,"searchIntent":string,"supportingKeywords":[string],"existingPath":string,"note":string}]}`,
    prompt: JSON.stringify({
      gaps,
      pages: pages.filter((page) => page.inSitemap && page.pageType !== "projekt").map((page) => ({ path: page.path, keyword: page.keyword })).slice(0, 400),
    }),
  });
  if (!parsed) return { gaps, blogs: [], existing: [] };
  const known = new Set(pages.map((page) => page.path));
  const blogs = parsed.gaps.filter((gap) => gap.decision === "blog" && gap.keyword.length >= 3 && !pages.some((page) => keywordCovers(page.keyword, gap.keyword))).slice(0, maxBlogs);
  const existing = parsed.gaps.filter((gap) => gap.decision === "existing" && known.has(gap.existingPath)).map((gap) => gap.existingPath);
  return {
    gaps: gaps.map((gap) => {
      const decision = parsed.gaps.find((candidate) => candidate.query === gap.query);
      return decision ? { ...gap, decision: decision.decision, keyword: decision.keyword || undefined, note: decision.note || (decision.existingPath ? `→ ${decision.existingPath}` : undefined) } : gap;
    }),
    blogs,
    existing,
  };
}

async function runPlanPhase(ownerId: string, run: FirebaseFirestore.DocumentData) {
  const settings = run.settings as SeoAutopilotSettings;
  const [rows, , pages] = await Promise.all([
    querySearchAnalytics({ ...lastDays(30), dimensions: ["query", "page"], rowLimit: 10_000 }) as Promise<QueryPageRow[]>,
    getSeoPerformance(ownerId, { force: true }),
    listSeoPages(ownerId),
  ]);
  const active = pages.filter((page) => page.inSitemap);
  const [cannibalization, gapResult] = await Promise.all([
    decideCannibalization(findCannibalization(rows, active), active),
    decideContentGaps(findContentGaps(rows, active), active, settings.maxNewArticles),
  ]);
  const plan: SeoAutopilotPlan & { blogQueue: typeof gapResult.blogs; existingGapPaths: string[] } = {
    cannibalization,
    improve: findImprovements(rows, active, settings.maxOptimize),
    content: gapResult.gaps,
    blogQueue: gapResult.blogs,
    existingGapPaths: gapResult.existing,
  };
  const real = cannibalization.filter((group) => group.decision?.real);
  await seoAutopilotReference(ownerId).update({
    plan: JSON.parse(JSON.stringify(plan)),
    phase: "cannibalization",
    log: FieldValue.arrayUnion(
      entry("plan", "info", `${rows.length} Search-Console-Zeilen ausgewertet: ${cannibalization.length} Überschneidungen (${real.length} echte Kannibalisierung), ${plan.improve.length} Seiten mit Potenzial, ${gapResult.blogs.length} neue Ratgeber-Themen.`),
    ),
  });
}

/* ------------------------------------------------------------------ */
/* Phase 2: Kannibalisierung auflösen                                   */
/* ------------------------------------------------------------------ */

async function runCannibalizationPhase(ownerId: string, run: FirebaseFirestore.DocumentData) {
  const plan = run.plan as SeoAutopilotPlan;
  const entries: SeoAutopilotLogEntry[] = [];
  let changed = 0;
  for (const group of plan.cannibalization) {
    if (!group.decision) continue;
    if (!group.decision.real) {
      entries.push(entry("cannibalization", "info", `„${group.query}“: keine echte Kannibalisierung – ${group.decision.note}`));
      continue;
    }
    for (const change of group.decision.changes) {
      await updateSeoPageKeyword(ownerId, change.pageId, change.newKeyword, "autopilot");
      changed += 1;
      entries.push(
        entry("cannibalization", "change", `„${group.query}“: ${change.path} zielt jetzt auf „${change.newKeyword}“ statt „${change.oldKeyword}“ – ${group.decision.primaryPath} behält das Thema. ${change.reason}`, {
          path: change.path,
          pageId: change.pageId,
        }),
      );
    }
  }
  await seoAutopilotReference(ownerId).update({ "stats.keywordsChanged": FieldValue.increment(changed), log: FieldValue.arrayUnion(...(entries.length ? entries : [entry("cannibalization", "info", "Keine Keyword-Änderungen nötig.")])) });
  // Phase erst umschalten, wenn der Umbau-Lauf angelegt ist – sonst sieht ein anderer Worker noch den alten Lauf
  await startOptimization(ownerId, { ...run, plan });
}

/* ------------------------------------------------------------------ */
/* Phase 3: Optimieren (parallele Worker der Lauf-Engine)               */
/* ------------------------------------------------------------------ */

async function startOptimization(ownerId: string, run: FirebaseFirestore.DocumentData) {
  const plan = run.plan as SeoAutopilotPlan & { existingGapPaths?: string[] };
  const settings = run.settings as SeoAutopilotSettings;
  const pages = await listSeoPages(ownerId);
  const byPath = new Map(pages.map((page) => [page.path, page]));
  const ids = [
    // Neu ausgerichtete Seiten und die jeweils primäre Seite des Konflikts
    ...plan.cannibalization.flatMap((group) =>
      group.decision?.real ? [...group.decision.changes.map((change) => change.pageId), byPath.get(group.decision.primaryPath)?.id ?? ""] : [],
    ),
    ...plan.improve.map((candidate) => candidate.pageId),
    ...(plan.existingGapPaths ?? []).map((path) => byPath.get(path)?.id ?? ""),
  ].filter((id) => id && pages.find((page) => page.id === id)?.editable);
  const queue = [...new Set(ids)].slice(0, settings.maxOptimize);
  if (!queue.length) {
    await seoAutopilotReference(ownerId).update({ phase: "content", log: FieldValue.arrayUnion(entry("optimize", "info", "Keine Seiten zum Optimieren.")) });
    return;
  }
  await startSeoRun(ownerId, queue, "apply", { forceAudit: true, autopilotRunId: String(run.runId) });
  await seoAutopilotReference(ownerId).update({
    phase: "optimize",
    progress: { done: 0, total: queue.length },
    log: FieldValue.arrayUnion(entry("optimize", "info", `${queue.length} Seiten werden gegen die Top 5 analysiert und umgebaut (mit Backup je Seite).`)),
  });
}

async function runOptimizeStep(ownerId: string, run: FirebaseFirestore.DocumentData, deadlineAt: number) {
  const seoRun = await seoRunReference(ownerId).get();
  const data = seoRun.data();
  if (!data || data.autopilotRunId !== run.runId) {
    await seoAutopilotReference(ownerId).update({ phase: "content" });
    return { pending: true, idle: false, message: "Optimierung übersprungen." };
  }
  const state = serializeSeoRun(data);
  if (state.status === "running") {
    const result = await runSeoStep(ownerId, deadlineAt);
    await seoAutopilotReference(ownerId).update({ progress: { done: serializeSeoRun((await seoRunReference(ownerId).get()).data()!).cursor, total: state.total } });
    return { pending: true, idle: result.idle, message: result.message };
  }
  // Lauf fertig (oder pausiert): Ergebnisse ins Protokoll, weiter zu Content – nur ein Worker
  const reference = seoAutopilotReference(ownerId);
  if (!(await acquireRunLock(reference, deadlineAt))) return { pending: true, idle: true, message: "Optimierung wird abgeschlossen …" };
  if ((await reference.get()).get("phase") !== "optimize") {
    await reference.update({ lockedUntil: 0 });
    return { pending: true, idle: false, message: "Optimierung abgeschlossen." };
  }
  const results = (Array.isArray(data.results) ? data.results : []) as SeoAutopilotRunResult[];
  const applied = results.filter((result) => result.status === "applied");
  await reference.update({
    lockedUntil: 0,
    phase: "content",
    progress: null,
    "stats.optimized": applied.length,
    log: FieldValue.arrayUnion(
      ...applied.slice(0, 80).map((result) => entry("optimize", "change", `${result.path}: ${result.detail ?? "umgebaut"}`, { path: result.path, pageId: result.pageId })),
      ...results.filter((result) => result.status === "failed").slice(0, 20).map((result) => entry("optimize", "warning", `${result.path}: ${result.error ?? "fehlgeschlagen"}`, { path: result.path, pageId: result.pageId })),
      entry("optimize", "info", `Optimierung abgeschlossen: ${applied.length} Seiten umgebaut, ${state.stats.skipped} übersprungen, ${state.stats.failed} Fehler.`),
    ),
  });
  return { pending: true, idle: false, message: "Optimierung abgeschlossen." };
}

type SeoAutopilotRunResult = { pageId: string; path: string; status: string; detail?: string; error?: string };

/* ------------------------------------------------------------------ */
/* Phase 4: Content erstellen (Blog-Pipeline)                           */
/* ------------------------------------------------------------------ */

async function queueContent(ownerId: string, run: FirebaseFirestore.DocumentData) {
  const settings = run.settings as SeoAutopilotSettings;
  const plan = run.plan as SeoAutopilotPlan & { blogQueue?: Array<{ keyword: string; serviceKey: CityServiceKey; cityName: string; titleIdea: string; searchIntent: string; supportingKeywords: string[]; query: string }> };
  const entries: SeoAutopilotLogEntry[] = [];
  let queued = 0;
  for (const blog of plan.blogQueue ?? []) {
    if (queued >= settings.maxNewArticles) break;
    const workflowId = await queueKeywordBlogWorkflow({
      ownerId,
      keyword: blog.keyword,
      serviceKey: blog.serviceKey,
      cityName: blog.cityName || "Olpe",
      titleIdea: blog.titleIdea || blog.keyword,
      searchIntent: blog.searchIntent || `Informationen zu ${blog.keyword}`,
      supportingKeywords: blog.supportingKeywords,
      autopilotRunId: String(run.runId),
    });
    if (workflowId) {
      queued += 1;
      entries.push(entry("content", "info", `Neuer Ratgeber geplant: „${blog.keyword}“ (Suchanfrage „${blog.query}“).`));
    } else {
      entries.push(entry("content", "warning", `„${blog.keyword}“ ist bereits einem Artikel zugeordnet – übersprungen.`));
    }
  }
  // Freie Plätze mit Themen der Blog-Pipeline füllen (Leistungen reihum)
  for (let index = 0; queued < settings.maxNewArticles; index += 1) {
    const serviceKey = CITY_SERVICE_KEYS[index % CITY_SERVICE_KEYS.length];
    const { cityName } = await queueOpenBlogWorkflow({ ownerId, serviceKey, autopilotRunId: String(run.runId) });
    queued += 1;
    entries.push(entry("content", "info", `Neuer Ratgeber geplant: ${serviceKey} in ${cityName} (Keyword wählt die Blog-Pipeline).`));
  }
  await seoAutopilotReference(ownerId).update({
    contentStartedAt: Date.now(),
    "stats.articlesQueued": queued,
    progress: { done: 0, total: queued },
    log: FieldValue.arrayUnion(...(entries.length ? entries : [entry("content", "info", "Keine neuen Inhalte geplant.")])),
  });
}

/** Reserviert einen offenen Blog-Workflow des Autopiloten für einen Schritt. */
async function claimWorkflow(runId: string) {
  const database = getAdminDatabase();
  const snapshot = await database.collection(BLOG_WORKFLOW_COLLECTION).where("autopilotRunId", "==", runId).get();
  const now = Date.now();
  const open = snapshot.docs.filter(
    (document) =>
      !["completed", "failed"].includes(String(document.get("stage"))) &&
      Number(document.get("autopilotBusyUntil") || 0) < now &&
      Number(document.get("nextAttemptAt") || 0) <= now,
  );
  for (const candidate of open) {
    const claimed = await database.runTransaction(async (transaction) => {
      const current = await transaction.get(candidate.ref);
      if (Number(current.get("autopilotBusyUntil") || 0) >= Date.now()) return false;
      transaction.update(candidate.ref, { autopilotBusyUntil: Date.now() + WORKFLOW_LEASE_MS });
      return true;
    });
    if (claimed) return candidate.ref;
  }
  return {
    remaining: snapshot.docs.filter((document) => !["completed", "failed"].includes(String(document.get("stage")))).length,
    total: snapshot.size,
    failed: snapshot.docs
      .filter((document) => document.get("stage") === "failed")
      .map((document) => ({ keyword: String(document.get("keyword") || document.get("cityName") || document.id), error: String(document.get("lastError") || "unbekannter Fehler").slice(0, 200) })),
  };
}

/** Ein Schritt der Blog-Pipeline (wie der Blog-Cron, nur für Autopilot-Workflows). */
async function advanceWorkflow(ownerId: string, reference: FirebaseFirestore.DocumentReference) {
  const stageBefore = String((await reference.get()).get("stage"));
  const response = await runBlogGeneration(
    new Request(`${generationSiteUrl()}/api/admin/generate-blog`, {
      method: "POST",
      headers: { authorization: `Bearer ${process.env.CRON_SECRET || ""}`, "content-type": "application/json" },
      body: JSON.stringify({ ownerId, workflowId: reference.id, mode: "run" }),
    }),
  );
  const data = (await response.json().catch(() => null)) as { success?: boolean; message?: string; error?: string } | null;
  if (response.ok && data?.success) {
    await reference.update({ autopilotBusyUntil: 0, failureRetryCount: 0 });
    return data.message ?? "Blog-Schritt erledigt.";
  }
  if (stageBefore === "n8n") {
    // n8n nicht erreichbar/fehlerhaft: Entwurf ohne n8n-Material fertigstellen statt den Artikel aufzugeben
    await reference.update({ autopilotBusyUntil: 0, skipN8n: true, stage: "links", lastError: `n8n übersprungen: ${String(data?.error ?? response.status).slice(0, 300)}` });
    return "n8n nicht erreichbar – Artikel wird ohne n8n fertiggestellt.";
  }
  const failures = Number((await reference.get()).get("failureRetryCount") || 0) + 1;
  await reference.update({
    autopilotBusyUntil: 0,
    failureRetryCount: failures,
    lastError: String(data?.error ?? `HTTP ${response.status}`).slice(0, 500),
    ...(failures >= WORKFLOW_MAX_FAILURES ? { stage: "failed" } : { nextAttemptAt: Date.now() + 60_000 * failures }),
  });
  return `Blog-Schritt fehlgeschlagen (${failures}/${WORKFLOW_MAX_FAILURES}): ${data?.error ?? response.status}`;
}

/** Fertige Vorschläge des Autopiloten veröffentlichen (oder zur Freigabe liegen lassen). */
async function publishProposals(ownerId: string, run: FirebaseFirestore.DocumentData) {
  const settings = run.settings as SeoAutopilotSettings;
  const snapshot = await getAdminDatabase().collection(BLOG_PROPOSAL_COLLECTION).where("autopilotRunId", "==", run.runId).get();
  const pending = snapshot.docs.filter((document) => document.get("status") === "pending" && !document.get("autopilotNotified"));
  const entries: SeoAutopilotLogEntry[] = [];
  let published = 0;
  for (const proposal of pending) {
    const title = String(proposal.get("draft.title") ?? proposal.get("keyword"));
    if (!settings.autoPublish) {
      await proposal.ref.update({ autopilotNotified: true });
      entries.push(entry("content", "info", `Ratgeber „${title}“ wartet auf Freigabe (Blog → Vorschläge).`));
      continue;
    }
    try {
      const result = await decideBlogProposal({ ownerId, proposalId: proposal.id, action: "accept" });
      published += 1;
      entries.push(entry("content", "change", `Ratgeber veröffentlicht: „${title}“`, { path: result.publishedPath ? `/blog/${result.publishedPath}` : undefined }));
    } catch (error) {
      await proposal.ref.update({ autopilotNotified: true });
      entries.push(entry("content", "warning", `„${title}“ nicht veröffentlicht: ${error instanceof Error ? error.message : "Fehler"} – liegt zur Freigabe bereit.`));
    }
  }
  if (entries.length) {
    await seoAutopilotReference(ownerId).update({ "stats.articlesPublished": FieldValue.increment(published), log: FieldValue.arrayUnion(...entries) });
  }
  return snapshot.size;
}

async function runContentStep(ownerId: string, run: FirebaseFirestore.DocumentData, deadlineAt: number) {
  const reference = seoAutopilotReference(ownerId);
  if (!run.contentStartedAt) {
    if (!(await acquireRunLock(reference, deadlineAt))) return { pending: true, idle: true, message: "Content wird geplant …" };
    await queueContent(ownerId, run).finally(() => reference.update({ lockedUntil: 0 }));
    return { pending: true, idle: false, message: "Neue Inhalte geplant." };
  }
  const claimed = await claimWorkflow(String(run.runId));
  if ("remaining" in claimed) {
    // Keine freie Arbeit: veröffentlichen und prüfen, ob die Phase fertig ist
    if (!(await acquireRunLock(reference, deadlineAt))) return { pending: true, idle: true, message: "Blogartikel in Arbeit …" };
    try {
      const proposals = await publishProposals(ownerId, run);
      await reference.update({ progress: { done: proposals, total: Number(run.stats?.articlesQueued || claimed.total) } });
      const timedOut = Date.now() - Number(run.contentStartedAt) > CONTENT_PHASE_MAX_MS;
      if (claimed.remaining === 0 || timedOut) {
        const failed = claimed.failed.map((failure) => entry("content", "warning", `Ratgeber „${failure.keyword}“ fehlgeschlagen: ${failure.error}`));
        const pendingNote = timedOut && claimed.remaining ? [entry("content", "warning", `${claimed.remaining} Artikel sind noch in Arbeit – sie laufen über den Blog-Cron weiter und landen als Vorschlag.`)] : [];
        await reference.update({
          phase: "summary",
          progress: null,
          ...(failed.length || pendingNote.length ? { log: FieldValue.arrayUnion(...failed, ...pendingNote) } : {}),
        });
      }
    } finally {
      await reference.update({ lockedUntil: 0 });
    }
    return { pending: true, idle: claimed.remaining > 0, message: claimed.remaining ? `${claimed.remaining} Artikel in Arbeit …` : "Inhalte fertig." };
  }
  const message = await advanceWorkflow(ownerId, claimed);
  return { pending: true, idle: false, message };
}

/* ------------------------------------------------------------------ */
/* Phase 5: Abschluss                                                    */
/* ------------------------------------------------------------------ */

async function runSummaryPhase(ownerId: string) {
  const summary = await buildSeoSiteSummary(ownerId).catch(() => null);
  const performance = await getSeoPerformance(ownerId, { force: true }).catch(() => null);
  await seoAutopilotReference(ownerId).update({
    phase: "done",
    status: "completed",
    finishedAt: Date.now(),
    progress: null,
    log: FieldValue.arrayUnion(
      entry(
        "summary",
        "info",
        `Fertig. Ø SEO-Score ${summary?.averageScore ?? "–"}, Plattform-Score heute ${performance?.platform.current ?? "–"}. Wirkung bei Google zeigt sich meist nach 2–6 Wochen im 30-Tage-Verlauf.`,
      ),
    ),
  });
}

/* ------------------------------------------------------------------ */
/* Steuerung                                                             */
/* ------------------------------------------------------------------ */

/** Ein Autopilot-Schritt (Browser-Worker und Cron). `idle` = kurz warten, andere Worker arbeiten. */
export async function runSeoAutopilotStep(ownerId: string, deadlineAt: number): Promise<{ pending: boolean; idle: boolean; message: string }> {
  const reference = seoAutopilotReference(ownerId);
  const run = (await reference.get()).data();
  if (!run || run.status !== "running") return { pending: false, idle: false, message: "Der Autopilot läuft nicht." };
  try {
    if (run.phase === "optimize") return await runOptimizeStep(ownerId, run, deadlineAt);
    if (run.phase === "content") return await runContentStep(ownerId, run, deadlineAt);
    if (!(await acquireRunLock(reference, deadlineAt))) return { pending: true, idle: true, message: "Ein anderer Schritt läuft …" };
    try {
      if (run.phase === "plan") await runPlanPhase(ownerId, run);
      else if (run.phase === "cannibalization") await runCannibalizationPhase(ownerId, run);
      else if (run.phase === "summary") await runSummaryPhase(ownerId);
    } finally {
      await reference.update({ lockedUntil: 0 });
    }
    const next = (await reference.get()).data();
    return { pending: next?.status === "running", idle: false, message: `Phase: ${next?.phase}` };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Fehler";
    console.error("SEO autopilot step failed", run.phase, error);
    await reference.update({ lastError: message.slice(0, 500), log: FieldValue.arrayUnion(entry(run.phase, "warning", `Fehler: ${message.slice(0, 300)}`)) });
    return { pending: true, idle: true, message };
  }
}

/**
 * Abgebrochenen oder zu früh beendeten Lauf fortsetzen: offene Seiten des Umbau-Laufs
 * weiterbearbeiten und fehlgeschlagene Ratgeber erneut anstoßen (ohne n8n, falls es daran lag).
 */
export async function resumeSeoAutopilot(ownerId: string) {
  const reference = seoAutopilotReference(ownerId);
  const [snapshot, seoRun] = await Promise.all([reference.get(), seoRunReference(ownerId).get()]);
  const run = snapshot.data();
  if (!run) throw new Error("Es gibt keinen Autopilot-Lauf.");
  if (run.status === "running") throw new Error("Der Autopilot läuft bereits.");
  if (!run.plan) throw new Error("Der Lauf hat noch keinen Plan – bitte neu starten.");
  if (seoRun.get("status") === "running" && seoRun.get("autopilotRunId") !== run.runId) {
    throw new Error("Es läuft gerade eine Analyse oder Umsetzung – bitte erst abwarten oder pausieren.");
  }

  const database = getAdminDatabase();
  const workflows = await database.collection(BLOG_WORKFLOW_COLLECTION).where("autopilotRunId", "==", run.runId).where("stage", "==", "failed").get();
  // Mit fertigem Entwurf: nur noch Links/Prüfung; sonst von vorn mit Keyword
  await Promise.all(
    workflows.docs.map((document) =>
      document.ref.update(
        document.get("generatedContent") || document.get("linkedContent")
          ? { stage: "links", skipN8n: true, failureRetryCount: 0, nextAttemptAt: 0, autopilotBusyUntil: 0 }
          : { stage: document.get("keyword") ? "research" : "keyword", failureRetryCount: 0, nextAttemptAt: 0, autopilotBusyUntil: 0 },
      ),
    ),
  );

  const ownRun = seoRun.get("autopilotRunId") === run.runId;
  const openPages = ownRun ? Number(seoRun.get("cursor") || 0) < (seoRun.get("queue")?.length ?? 0) || Object.keys(seoRun.get("progress") ?? {}).length > 0 : false;
  if (ownRun && openPages) await seoRunReference(ownerId).update({ status: "running" });
  const phase: SeoAutopilotPhase = ownRun && openPages ? "optimize" : run.contentStartedAt ? "content" : run.phase === "done" || run.phase === "summary" ? "optimize" : run.phase;
  await reference.update({
    status: "running",
    phase,
    finishedAt: null,
    lastError: null,
    lockedUntil: 0,
    // Neue Frist für die Blog-Phase; Inhalte sind bereits eingeplant und werden nicht doppelt angelegt
    ...(run.contentStartedAt ? { contentStartedAt: Date.now() } : {}),
    log: FieldValue.arrayUnion(
      entry(phase, "info", `Autopilot fortgesetzt${workflows.size ? ` – ${workflows.size} fehlgeschlagene Ratgeber werden erneut erstellt` : ""}${ownRun && openPages ? ", offene Seiten werden weiter umgebaut" : ""}.`),
    ),
  });
}

/** Wöchentlicher Neustart, wenn aktiviert (vom Cron aufgerufen). */
export async function restartWeeklyAutopilot(ownerId: string) {
  const snapshot = await seoAutopilotReference(ownerId).get();
  const data = snapshot.data();
  if (!data?.settings?.weekly || data.status === "running") return false;
  if (Date.now() - Number(data.finishedAt || data.startedAt || 0) < 7 * 24 * 60 * 60 * 1_000) return false;
  await startSeoAutopilot(ownerId, data.settings as SeoAutopilotSettings);
  return true;
}
