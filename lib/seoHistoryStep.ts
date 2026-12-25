import "server-only";

import { getAdminDatabase } from "@/lib/firebaseAdmin";
import { recordRuntimeDeploy } from "@/lib/seoDeploys";
import { syncGoogleUpdates } from "@/lib/seoGoogleUpdates";
import { ANALYSIS_COLLECTION, berlinDay, computeHistory } from "@/lib/seoHistoryAnalysis";
import { runArchiveStep } from "@/lib/seoGscArchive";

/**
 * Verlauf im Cron: GSC-Archiv (täglich, Rückfüllung in Schritten), danach einmal am Tag
 * Google-Updates, Deploy-Ereignis und die Auswertung aller Seiten.
 */

/** Höchstens so lange darf ein Schritt andere Cron-Aufgaben aufhalten. */
const ARCHIVE_BUDGET_MS = 25_000;
const LOCK_MS = 3 * 60_000;

const reference = (ownerId: string) => getAdminDatabase().collection(ANALYSIS_COLLECTION).doc(`${ownerId}__state`);

async function claim(ownerId: string, now: number) {
  return getAdminDatabase().runTransaction(async (transaction) => {
    const state = await transaction.get(reference(ownerId));
    if (Number(state.get("lockedUntil") || 0) > now) return null;
    transaction.set(reference(ownerId), { ownerId, lockedUntil: now + LOCK_MS }, { merge: true });
    return { analyzedDay: String(state.get("analyzedDay") || ""), commit: String(state.get("commit") || "") };
  });
}

export async function runSeoHistoryStep(ownerId: string, deadlineAt: number) {
  const now = Date.now();
  const state = await claim(ownerId, now);
  if (!state) return [];
  const messages: string[] = [];
  const update: Record<string, unknown> = { lockedUntil: 0 };
  const step = async (name: string, run: () => Promise<void>) => {
    try {
      await run();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.warn(`SEO-Verlauf: ${name} fehlgeschlagen`, message);
      messages.push(`${name} fehlgeschlagen: ${message.slice(0, 200)}`);
    }
  };
  try {
    let backfilled = false;
    await step("GSC-Archiv", async () => {
      const archive = await runArchiveStep(ownerId, Math.min(deadlineAt, now + ARCHIVE_BUDGET_MS));
      messages.push(...archive.messages);
      backfilled = Boolean(archive.status.backfillCompletedAt);
    });
    const commit = process.env.VERCEL_GIT_COMMIT_SHA?.trim() ?? "";
    if (commit && commit !== state.commit) {
      await step("Deploy-Ereignis", async () => {
        if (await recordRuntimeDeploy(ownerId)) update.commit = commit;
      });
    }
    const today = berlinDay(now);
    if (backfilled && state.analyzedDay !== today && deadlineAt - Date.now() > 45_000) {
      await step("Google-Updates", async () => void (await syncGoogleUpdates(ownerId)));
      await step("Auswertung", async () => {
        const result = await computeHistory(ownerId);
        update.analyzedDay = today;
        messages.push(`Verlauf ausgewertet: ${result.pages} Seiten, ${result.tasks} Aufgaben`);
      });
    }
  } finally {
    await reference(ownerId).set(update, { merge: true });
  }
  return messages;
}
