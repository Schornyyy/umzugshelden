import type { SeoGscTotals } from "@/types/seo/SeoCenter";

/** Ergebnis der Erfolgskontrolle einer automatischen Änderung. */
export type SeoMoneyLoopVerdict = "pending" | "improved" | "neutral" | "worse" | "reverted" | "unchanged";

/** Eine automatische Verbesserung einer Money Page mit Ausgangswerten für die Erfolgskontrolle. */
export interface SeoMoneyLoopChange {
  pageId: string;
  path: string;
  keyword: string;
  reason: string;
  startedAt: number;
  /** Search-Console-Werte der Seite (30 Tage) vor der Änderung. */
  baseline: SeoGscTotals;
  rankBefore: number | null;
  verdict: SeoMoneyLoopVerdict;
  evaluatedAt?: number;
  current?: SeoGscTotals;
  rankAfter?: number | null;
  detail?: string;
}

export interface SeoMoneyLoopSettings {
  enabled: boolean;
  /** Money Pages, die höchstens pro Tag überarbeitet werden. */
  maxPerDay: number;
  /** Nach so vielen Tagen wird geprüft, ob die Änderung geholfen hat; so lange bleibt die Seite unangetastet. */
  evaluateAfterDays: number;
  /** Verschlechterte Seiten automatisch auf den Stand vor der Änderung zurücksetzen. */
  autoRevert: boolean;
}

export interface SeoMoneyLoopState {
  settings: SeoMoneyLoopSettings;
  lastRunAt: number | null;
  /** Neueste zuerst. */
  changes: SeoMoneyLoopChange[];
  log: Array<{ at: number; message: string }>;
}

export const DEFAULT_MONEY_LOOP_SETTINGS: SeoMoneyLoopSettings = {
  enabled: true,
  maxPerDay: 3,
  evaluateAfterDays: 28,
  autoRevert: true,
};
