"use server";

import { z } from "zod";
import { authorizeAdminIdToken } from "@/lib/adminApiAuth";
import { saveDataForSeoBudget } from "@/lib/dataForSeoBudget";
import { addManualGoogleUpdate } from "@/lib/seoGoogleUpdates";
import { saveTaskState } from "@/lib/seoHistoryAnalysis";
import { compareVersions, getHistoryOverview, getPageHistory, restorePageVersion } from "@/lib/seoHistoryView";
import { buildSeoInsights, readSerpHistoryView } from "@/lib/seoInsightsServer";
import { previewKeywordResearch, readPageKeywords, runKeywordResearch } from "@/lib/seoPageKeywords";
import { TASK_SNOOZE_DAYS, TASK_TITLES, type TaskKind } from "@/lib/seoTasks";

const authSchema = z.object({ token: z.string().min(1), ownerId: z.string().trim().min(1).max(200) });
const id = z.string().trim().min(1).max(200);
const pageSchema = authSchema.extend({ pageId: id });

type ActionResult<T> = { success: true; data: T } | { success: false; error: string };

async function guarded<S extends z.ZodTypeAny, T>(schema: S, input: unknown, fallback: string, run: (parsed: z.infer<S>) => Promise<T>): Promise<ActionResult<T>> {
  try {
    const parsed = schema.parse(input) as z.infer<S> & z.infer<typeof authSchema>;
    if (!(await authorizeAdminIdToken(parsed.token, parsed.ownerId))) return { success: false, error: "Keine Berechtigung." };
    return { success: true, data: await run(parsed) };
  } catch (error) {
    console.warn(fallback, error instanceof Error ? error.message : error);
    return { success: false, error: error instanceof z.ZodError ? error.issues[0]?.message ?? fallback : error instanceof Error ? error.message : fallback };
  }
}

export async function getSeoHistoryOverviewAction(input: z.infer<typeof authSchema>) {
  return guarded(authSchema, input, "Verlauf konnte nicht geladen werden.", (parsed) => getHistoryOverview(parsed.ownerId));
}

export async function getSeoPageHistoryAction(input: z.infer<typeof pageSchema>) {
  return guarded(pageSchema, input, "Verlauf der Seite konnte nicht geladen werden.", (parsed) => getPageHistory(parsed.ownerId, parsed.pageId));
}

const taskSchema = pageSchema.extend({ kind: z.enum(Object.keys(TASK_TITLES) as [TaskKind, ...TaskKind[]]), status: z.enum(["erledigt", "später"]) });

export async function setSeoTaskStateAction(input: z.infer<typeof taskSchema>) {
  return guarded(taskSchema, input, "Aufgabe konnte nicht gespeichert werden.", async (parsed) => {
    const now = Date.now();
    await saveTaskState(parsed.ownerId, parsed.pageId, { kind: parsed.kind, status: parsed.status, at: now, until: now + TASK_SNOOZE_DAYS[parsed.status] * 86_400_000 });
    return true;
  });
}

const budgetSchema = authSchema.extend({ monthlyBudgetUsd: z.number().min(0).max(1_000) });

export async function saveSeoBudgetAction(input: z.infer<typeof budgetSchema>) {
  return guarded(budgetSchema, input, "Budget konnte nicht gespeichert werden.", async (parsed) => {
    await saveDataForSeoBudget(parsed.ownerId, parsed.monthlyBudgetUsd);
    return true;
  });
}

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u, "Datum im Format JJJJ-MM-TT angeben.");
const updateSchema = authSchema.extend({ title: z.string().trim().min(3).max(150), from: date, to: date });

export async function addGoogleUpdateAction(input: z.infer<typeof updateSchema>) {
  return guarded(updateSchema, input, "Google-Update konnte nicht gespeichert werden.", async (parsed) => {
    await addManualGoogleUpdate(parsed.ownerId, { title: parsed.title, from: parsed.from, to: parsed.to });
    return true;
  });
}

const compareSchema = authSchema.extend({ versionId: id, otherId: id.optional() });

export async function compareSeoVersionsAction(input: z.infer<typeof compareSchema>) {
  return guarded(compareSchema, input, "Vergleich fehlgeschlagen.", (parsed) => compareVersions(parsed.ownerId, parsed.versionId, parsed.otherId));
}

const restoreSchema = authSchema.extend({ versionId: id });

export async function restoreSeoVersionAction(input: z.infer<typeof restoreSchema>) {
  return guarded(restoreSchema, input, "Wiederherstellen fehlgeschlagen.", (parsed) => restorePageVersion(parsed.ownerId, parsed.versionId, "SEO-Center (Admin)"));
}

const researchSchema = authSchema.extend({ pageId: id.optional(), topic: z.string().trim().max(80).optional(), withIdeas: z.boolean().optional() });

export async function getSeoPageKeywordsAction(input: z.infer<typeof researchSchema>) {
  return guarded(researchSchema, input, "Keywords konnten nicht geladen werden.", (parsed) => readPageKeywords(parsed.ownerId, parsed));
}

export async function previewSeoKeywordResearchAction(input: z.infer<typeof researchSchema>) {
  return guarded(researchSchema, input, "Vorschau fehlgeschlagen.", (parsed) => previewKeywordResearch(parsed.ownerId, parsed));
}

export async function runSeoKeywordResearchAction(input: z.infer<typeof researchSchema>) {
  return guarded(researchSchema, input, "Keyword-Recherche fehlgeschlagen.", (parsed) => runKeywordResearch(parsed.ownerId, parsed));
}

/** Wöchentliche Auswertung (Sichtbarkeit, Rankings, SERPs, Konkurrenz) – nur lesen. */
export async function getSeoInsightsAction(input: z.infer<typeof authSchema>) {
  return guarded(authSchema, input, "Auswertung konnte nicht geladen werden.", (parsed) => buildSeoInsights(parsed.ownerId));
}

/** Alle gespeicherten SERPs einer Seite – nur lesen. */
export async function getSeoSerpHistoryAction(input: z.infer<typeof pageSchema>) {
  return guarded(pageSchema, input, "SERPs konnten nicht geladen werden.", (parsed) => readSerpHistoryView(parsed.ownerId, parsed.pageId));
}
