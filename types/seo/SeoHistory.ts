import type { ChangeSummary, PageDiff } from "@/lib/pageDiff";
import type { CauseResult } from "@/lib/seoCauses";
import type { Comparison, Verdict, VerdictBasis } from "@/lib/seoChange";
import type { Totals } from "@/lib/seoGscData";
import type { PageTask, TaskState } from "@/lib/seoTasks";

/** Auslöser einer Inhaltsänderung. */
export const CHANGE_TRIGGERS = [
  "admin",
  "seo-center",
  "money-loop",
  "autopilot",
  "lokalisierung",
  "optimierung-cron",
  "mcp",
  "skript",
  "zuruecksetzen",
  "vorlage",
] as const;
export type ChangeTrigger = (typeof CHANGE_TRIGGERS)[number];

export type ChangeContext = {
  trigger: ChangeTrigger;
  /** Person oder Prozess, z. B. E-Mail, „SEO-Cron“, „Claude (MCP)“. */
  actor: string;
  reason: string;
};

export interface PageVersionMeta {
  id: string;
  ownerId: string;
  /** Öffentlicher Pfad bzw. `vorlage:<leistung>`. */
  path: string;
  documentPath: string;
  at: number;
  trigger: ChangeTrigger;
  actor: string;
  reason: string;
  /** Gab es das Dokument vor der Änderung? */
  existed: boolean;
  summary: ChangeSummary;
  /** Vollständiger alter Stand vorhanden? */
  restorable: boolean;
  /** Aus alten Protokollen übernommen (Quelle). */
  legacy?: string;
}

export const SEO_EVENT_TYPES = [
  "aenderung",
  "vorlage",
  "deploy",
  "automatik",
  "index-gelesen",
  "index-status",
  "canonical",
  "serp",
  "google-update",
  "nachfrage",
  "kannibalisierung",
] as const;
export type SeoEventType = (typeof SEO_EVENT_TYPES)[number];

export interface SeoEvent {
  id: string;
  ownerId: string;
  /** Betroffene Pfade; `*` = ganze Website. */
  paths: string[];
  at: number;
  /** Bis wann (mehrtägige Ereignisse wie Google-Updates). */
  endAt?: number | null;
  type: SeoEventType;
  title: string;
  detail: string;
  source: string;
  trigger?: ChangeTrigger;
  versionId?: string;
}

export type QueryChange = {
  query: string;
  verdict: Verdict;
  basis?: VerdictBasis | null;
  current: Totals;
  previous: Totals;
};

/** Täglich vorberechnet: Veränderung, Ursachen und nächste Aufgabe einer Seite. */
export interface PageAnalysis {
  ownerId: string;
  pageId: string;
  path: string;
  computedAt: number;
  /** Letzter vollständiger Tag der Auswertung. */
  end: string;
  w7: Comparison;
  d28: Comparison;
  /** Gleich lange Zeiträume vor und nach dem Lesen der letzten Änderung. */
  sinceChange: (Comparison & { changeDate: string; readDate: string }) | null;
  queries: QueryChange[];
  causes: CauseResult;
  /** null = keine Money Page. */
  task: PageTask | null;
}

export interface OverviewRow {
  pageId: string;
  path: string;
  keyword: string;
  money: boolean;
  verdict: Verdict;
  weekVerdict: Verdict;
  basis?: VerdictBasis | null;
  weekBasis?: VerdictBasis | null;
  current: Totals;
  previous: Totals;
  week: { current: Totals; previous: Totals };
  cause: string;
  causeStatus: CauseResult["status"];
  task: PageTask | null;
}

export interface HistoryOverview {
  ownerId: string;
  computedAt: number;
  end: string;
  site: { w7: Comparison; d28: Comparison };
  rows: OverviewRow[];
}

export interface HistoryOverviewView {
  overview: HistoryOverview | null;
  /** „Heute wichtig“: höchstens fünf, ohne erledigte und verschobene. */
  today: Array<OverviewRow & { task: PageTask }>;
  /** Alle offenen Aufgaben nach Wirkung (ohne erledigte und verschobene). */
  tasks: Array<OverviewRow & { task: PageTask }>;
  events: SeoEvent[];
  archive: { firstDate: string | null; lastDate: string | null; pendingMonths: number; errors: string[] } | null;
  usage: { month: string; spent: number; calls: number; budget: number };
}

export interface PageHistoryView {
  pageId: string;
  path: string;
  url: string;
  keyword: string;
  money: boolean;
  analysis: PageAnalysis | null;
  /** Tageswerte der letzten 12 Monate aus dem Search-Console-Archiv. */
  days: Array<{ date: string; clicks: number; impressions: number; position: number | null; provisional: boolean }>;
  events: SeoEvent[];
  versions: PageVersionMeta[];
  /** Tag, an dem Google die letzte Änderung gelesen hat bzw. Tag der Änderung. */
  lastChange: string | null;
  taskState: TaskState | null;
}

export interface VersionComparison {
  fromLabel: string;
  toLabel: string;
  diff: PageDiff;
}
