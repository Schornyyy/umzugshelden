import { NextResponse } from "next/server";
import { z } from "zod";
import { authorizeAdminOwnerOrCron } from "@/lib/adminApiAuth";
import { runSeoAutopilotStep } from "@/lib/seoAutopilot";

export const runtime = "nodejs";
/** Ein Schritt bearbeitet mehrere Seiten parallel oder einen Blog-Schritt; Gemini braucht unter Last bis zu ~55 s. */
export const maxDuration = 120;

const WORK_BUDGET_MS = 110_000;

/** Ein Arbeitsschritt des SEO-Autopiloten (Browser-Worker). */
export async function POST(request: Request) {
  const deadlineAt = Date.now() + WORK_BUDGET_MS;
  const parsed = z.object({ ownerId: z.string().trim().min(1).max(200) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ success: false, error: "Ungültige Anfrage." }, { status: 400 });
  if (!(await authorizeAdminOwnerOrCron(request, parsed.data.ownerId))) {
    return NextResponse.json({ success: false, error: "Nicht autorisiert" }, { status: 401 });
  }
  try {
    return NextResponse.json({ success: true, ...(await runSeoAutopilotStep(parsed.data.ownerId, deadlineAt)) });
  } catch (error) {
    console.error("SEO autopilot step failed", error);
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : "Fehler" }, { status: 500 });
  }
}
