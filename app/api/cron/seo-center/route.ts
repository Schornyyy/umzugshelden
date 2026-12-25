import { runSeoHistoryStep } from "@/lib/seoHistoryStep";
import { NextResponse } from "next/server";
import { authorizeCronRequest } from "@/lib/adminApiAuth";
import { restartWeeklyAutopilot, runManualContentStep, runSeoAutopilotStep, seoAutopilotReference } from "@/lib/seoAutopilot";
import { runRankTracking, runSeoStep, seoRunReference } from "@/lib/seoCenterRun";
import { refreshDueIndexStatuses } from "@/lib/seoIndexStatus";
import { refreshDueKeywordResearch } from "@/lib/seoKeywordResearch";
import { runSeoMoneyLoop } from "@/lib/seoMoneyLoop";

export const runtime = "nodejs";
/** Ein Schritt bearbeitet mehrere Seiten parallel; Gemini braucht unter Last bis zu ~55 s. */
export const maxDuration = 120;

const WORK_BUDGET_MS = 110_000;
/** Ein Analyse- oder Inhaltsschritt braucht bis zu ~60 s. */
const NEXT_STEP_MIN_MS = 65_000;
/** Parallele Worker je Cron-Aufruf (× 6 Seiten je Schritt); begrenzt, weil DataForSEO nur wenige Live-Abfragen gleichzeitig schafft. */
const CRON_WORKERS = 4;

type StepResult = { pending: boolean; idle?: boolean; message: string };

/** Mehrere Worker parallel; jeder macht Schritte, solange sicher Zeit für einen weiteren bleibt. */
async function runWorkers(step: () => Promise<StepResult>, deadlineAt: number) {
  const messages: string[] = [];
  let pending = true;
  await Promise.all(
    Array.from({ length: CRON_WORKERS }, async () => {
      let result = await step();
      messages.push(result.message);
      while (result.pending && !result.idle && deadlineAt - Date.now() > NEXT_STEP_MIN_MS) {
        result = await step();
        messages.push(result.message);
      }
      pending &&= result.pending;
    }),
  );
  return { pending, messages };
}

/**
 * Arbeitet den SEO-Autopiloten bzw. einen laufenden Analyse-/Umsetzungs-Lauf ab;
 * danach kommen von Hand angestoßene Ratgeber; ist nichts aktiv, startet der wöchentliche Autopilot (falls aktiviert), sonst
 * einmal täglich die Money-Page-Automatik; dazwischen läuft das Rank-Tracking
 * (Money Pages alle 3 Tage, übrige Seiten wöchentlich) und die Prüfung, welche Seiten Google kennt.
 */
export async function GET(request: Request) {
  const deadlineAt = Date.now() + WORK_BUDGET_MS;
  if (!authorizeCronRequest(request)) {
    return NextResponse.json({ success: false, error: "Nicht autorisiert" }, { status: 401 });
  }
  const ownerId = process.env.NEXT_PUBLIC_OWNERID?.trim();
  if (!ownerId) return NextResponse.json({ success: false, error: "NEXT_PUBLIC_OWNERID fehlt" }, { status: 500 });
  try {
    // Zuerst der Verlauf (kurz): GSC-Archiv und einmal am Tag die Auswertung
    const history = await runSeoHistoryStep(ownerId, deadlineAt).catch((error: unknown) => {
      console.warn("SEO cron: Verlauf fehlgeschlagen", error instanceof Error ? error.message : error);
      return [] as string[];
    });
    if (history.length) console.info(`SEO-Verlauf: ${history.join(" · ")}`);
    if ((await seoAutopilotReference(ownerId).get()).get("status") === "running") {
      return NextResponse.json({ success: true, mode: "autopilot", ...(await runWorkers(() => runSeoAutopilotStep(ownerId, deadlineAt), deadlineAt)) });
    }
    const run = await seoRunReference(ownerId).get();
    if (run.get("status") === "running") {
      return NextResponse.json({ success: true, mode: run.get("mode") ?? "audit", ...(await runWorkers(() => runSeoStep(ownerId, deadlineAt), deadlineAt)) });
    }
    // Von Hand angestoßene Ratgeber (Schritt für Schritt, bis zu drei je Aufruf)
    const contentMessages: string[] = [];
    for (let index = 0; index < 3 && deadlineAt - Date.now() > NEXT_STEP_MIN_MS; index += 1) {
      const message = await runManualContentStep(ownerId);
      if (!message) break;
      contentMessages.push(message);
    }
    if (contentMessages.length) return NextResponse.json({ success: true, mode: "manual-content", messages: contentMessages });
    if (await restartWeeklyAutopilot(ownerId)) {
      return NextResponse.json({ success: true, mode: "autopilot", messages: ["Wöchentlicher Autopilot gestartet."] });
    }
    // Einmal im Monat neue Keywords und Suchvolumen recherchieren (Grundlage für Chancen und Automatik)
    const research = await refreshDueKeywordResearch(ownerId).catch((error: unknown) => {
      console.warn("SEO cron: Keyword-Recherche fehlgeschlagen", error instanceof Error ? error.message : error);
      return null;
    });
    if (research) return NextResponse.json({ success: true, mode: "keyword-research", messages: [research] });
    const moneyLoop = await runSeoMoneyLoop(ownerId);
    if (moneyLoop) return NextResponse.json({ success: true, mode: "money-loop", ...moneyLoop });
    const [ranks, index] = await Promise.all([runRankTracking(ownerId, deadlineAt), refreshDueIndexStatuses(ownerId, deadlineAt)]);
    return NextResponse.json({ success: true, mode: "rank-tracking", ...ranks, index });
  } catch (error) {
    console.error("SEO cron failed", error);
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : "Fehler" }, { status: 500 });
  }
}
