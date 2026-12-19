import type { CityServiceKey } from "@/types/city/CityServicePage";

/**
 * Art einer Chance:
 * lost = Positionen verloren · striking = knapp vor den Top 3 · ctr = Klickrate zu niedrig ·
 * cannibal = Anfrage landet auf der falschen eigenen Seite · demand = gesucht, aber nicht sichtbar ·
 * weak = schwache Seite · newTopic = Thema ohne eigene Seiten · gap = Anfragen ohne passende Seite.
 */
export type SeoOpportunityKind = "lost" | "striking" | "ctr" | "cannibal" | "demand" | "weak" | "newTopic" | "gap";

export interface SeoOpportunityEvidence {
  keyword: string;
  /** Suchen pro Monat laut Google Ads (null = unbekannt oder unter 10). */
  volume: number | null;
  impressions: number;
  clicks: number;
  position: number | null;
  previousPosition: number | null;
  cpc: number | null;
}

export type SeoOpportunityAction =
  | { type: "improve"; pageIds: string[] }
  | { type: "landing"; keyword: string; serviceKey: CityServiceKey }
  | { type: "view"; tab: "keywords"; filter: "noPage" }
  | { type: "manual"; hint: string };

export interface SeoOpportunity {
  id: string;
  kind: SeoOpportunityKind;
  title: string;
  /** Wichtigster Grund in einem Satz. */
  summary: string;
  reasons: Array<{ kind: SeoOpportunityKind; text: string }>;
  /** Geschätzte zusätzliche Klicks pro Monat, wenn das Ziel (Top 3) erreicht wird. */
  potentialClicks: number;
  /** Was diese Klicks bei Google Ads kosten würden (€ pro Monat) – Maß für den Wert. */
  valueEur: number;
  /** Nachfrage pro Monat (Suchen bzw. Impressionen). */
  demand: number;
  pageId: string | null;
  path: string | null;
  evidence: SeoOpportunityEvidence[];
  action: SeoOpportunityAction;
}

export interface SeoOpportunitySummary {
  opportunities: SeoOpportunity[];
  potentialClicks: number;
  valueEur: number;
  counts: Partial<Record<SeoOpportunityKind, number>>;
}
