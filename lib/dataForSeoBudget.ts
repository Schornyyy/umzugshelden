import { budgetAllows } from "@/lib/seoKeywordAssignment";
import "server-only";

import { FieldValue } from "firebase-admin/firestore";
import { getAdminDatabase } from "@/lib/firebaseAdmin";

/** DataForSEO kostet Geld: Verbrauch je Monat mitschreiben und ab der eingestellten Grenze nichts mehr abfragen. */

export const USAGE_COLLECTION = "seoUsage_umzugshelden";
export const DEFAULT_MONTHLY_BUDGET_USD = 20;
const MEMO_MS = 60_000;

export class DataForSeoBudgetError extends Error {
  constructor(spent: number, budget: number) {
    super(`DataForSEO: Monatsbudget erreicht (${spent.toFixed(2)} $ von ${budget.toFixed(2)} $) – nichts abgefragt.`);
    this.name = "DataForSeoBudgetError";
  }
}

const monthKey = (now = Date.now()) => new Date(now).toISOString().slice(0, 7);
const ownerIdOfSite = () => process.env.NEXT_PUBLIC_OWNERID?.trim() ?? "";
const usageReference = (ownerId: string, month: string) => getAdminDatabase().collection(USAGE_COLLECTION).doc(`${ownerId}__${month}`);
const settingsReference = (ownerId: string) => getAdminDatabase().collection(USAGE_COLLECTION).doc(`${ownerId}__settings`);

let memo: { at: number; usage: { month: string; spent: number; calls: number; budget: number } } | null = null;

export async function readDataForSeoUsage(ownerId: string, options: { fresh?: boolean } = {}) {
  const month = monthKey();
  if (!options.fresh && memo && Date.now() - memo.at < MEMO_MS && memo.usage.month === month) return memo.usage;
  const [usage, settings] = await getAdminDatabase().getAll(usageReference(ownerId, month), settingsReference(ownerId));
  const stored = settings.get("monthlyBudgetUsd");
  const result = {
    month,
    spent: Number(usage.get("cost") || 0),
    calls: Number(usage.get("calls") || 0),
    budget: typeof stored === "number" ? stored : DEFAULT_MONTHLY_BUDGET_USD,
  };
  memo = { at: Date.now(), usage: result };
  return result;
}

export async function saveDataForSeoBudget(ownerId: string, monthlyBudgetUsd: number) {
  if (!Number.isFinite(monthlyBudgetUsd) || monthlyBudgetUsd < 0 || monthlyBudgetUsd > 1_000) throw new Error("Budget muss zwischen 0 und 1.000 $ liegen.");
  await settingsReference(ownerId).set({ ownerId, monthlyBudgetUsd });
  memo = null;
}

/** Vor jeder Abfrage; `estimate` = erwartete Kosten einer größeren Aktion. */
export async function assertDataForSeoBudget(estimate = 0, ownerId = ownerIdOfSite()) {
  if (!ownerId) return;
  const { spent, budget } = await readDataForSeoUsage(ownerId);
  if (!budgetAllows(spent, budget, estimate)) throw new DataForSeoBudgetError(spent, budget);
}

export async function recordDataForSeoCost(cost: number, ownerId = ownerIdOfSite()) {
  if (!ownerId || !(cost > 0)) return;
  if (memo) memo.usage.spent += cost;
  await usageReference(ownerId, monthKey())
    .set({ ownerId, month: monthKey(), cost: FieldValue.increment(cost), calls: FieldValue.increment(1), updatedAt: Date.now() }, { merge: true })
    .catch((error: unknown) => console.warn("DataForSEO-Verbrauch nicht gespeichert", error instanceof Error ? error.message : error));
}
