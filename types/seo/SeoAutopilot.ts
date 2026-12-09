export type SeoAutopilotPhase = "plan" | "cannibalization" | "optimize" | "content" | "summary" | "done";

export interface SeoAutopilotSettings {
  /** Höchstzahl der Seiten, die analysiert und umgebaut werden. */
  maxOptimize: number;
  /** Höchstzahl neuer Blogartikel. */
  maxNewArticles: number;
  /** Neue Artikel ohne Freigabe veröffentlichen. */
  autoPublish: boolean;
  /** Jede Woche automatisch erneut starten. */
  weekly: boolean;
}

export interface SeoAutopilotLogEntry {
  at: number;
  phase: SeoAutopilotPhase;
  kind: "info" | "change" | "warning";
  text: string;
  path?: string;
  pageId?: string;
}

export interface SeoCannibalPage {
  path: string;
  pageId: string | null;
  impressions: number;
  clicks: number;
  position: number;
}

export interface SeoCannibalGroup {
  query: string;
  impressions: number;
  pages: SeoCannibalPage[];
  /** Seite, deren Keyword die Anfrage am besten trifft, aber (noch) keine Impressionen bekommt. */
  targetPath?: string;
  decision?: {
    real: boolean;
    primaryPath: string;
    note: string;
    changes: Array<{ pageId: string; path: string; oldKeyword: string; newKeyword: string; reason: string }>;
  };
}

export interface SeoImproveCandidate {
  pageId: string;
  path: string;
  keyword: string;
  reason: string;
  position: number | null;
  impressions: number;
}

export interface SeoContentGap {
  query: string;
  impressions: number;
  position: number;
  decision?: "blog" | "existing" | "skip";
  keyword?: string;
  note?: string;
  workflowId?: string | null;
}

export interface SeoAutopilotPlan {
  cannibalization: SeoCannibalGroup[];
  improve: SeoImproveCandidate[];
  content: SeoContentGap[];
}

export interface SeoAutopilotRun {
  runId: string;
  status: "running" | "stopped" | "completed" | "failed";
  phase: SeoAutopilotPhase;
  settings: SeoAutopilotSettings;
  plan: SeoAutopilotPlan | null;
  log: SeoAutopilotLogEntry[];
  stats: { keywordsChanged: number; optimized: number; articlesQueued: number; articlesPublished: number };
  /** Fortschritt der laufenden Phase (z. B. Umbau 12/40). */
  progress: { done: number; total: number } | null;
  lastError: string | null;
  startedAt: number;
  finishedAt: number | null;
}

export const DEFAULT_AUTOPILOT_SETTINGS: SeoAutopilotSettings = {
  maxOptimize: 40,
  maxNewArticles: 5,
  autoPublish: true,
  weekly: false,
};
