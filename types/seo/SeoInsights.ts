import type { SeoEventType } from "@/types/seo/SeoHistory";

/**
 * Wöchentliche Auswertung im Stil von Sistrix: Sichtbarkeit, Rankings, SERPs und Konkurrenz
 * je Kalenderwoche. Eigene Plätze aus der Search Console, Konkurrenz aus den SERP-Abfragen.
 */

/** Werte einer Kalenderwoche: Klicks, Impressionen, Ø Position (nach Impressionen gewichtet). */
export type WeekCell = [clicks: number, impressions: number, position: number];

export interface InsightWeek {
  /** z. B. `2026-W51` */
  key: string;
  /** z. B. `KW 51` */
  label: string;
  /** Montag und Sonntag (YYYY-MM-DD). */
  from: string;
  to: string;
  /** Enthält Tage, deren Zahlen Google noch nachträgt. */
  provisional: boolean;
}

export interface InsightKeyword {
  keyword: string;
  /** Suche mit Kaufabsicht (lib/seoIntent). */
  money: boolean;
  /** Suchvolumen pro Monat laut DataForSEO, falls recherchiert. */
  volume: number | null;
  /** Gewicht für die Sichtbarkeit: Suchvolumen, sonst Ø Impressionen pro Monat. */
  weight: number;
  cpc: number | null;
  /** Je Woche (Reihenfolge wie `weeks`); null = in der Woche nicht gezeigt. */
  weeks: Array<WeekCell | null>;
  /** Eigene Seiten mit den meisten Impressionen der letzten 4 Wochen: [Pfad, Impressionen]. */
  urls: Array<[path: string, impressions: number]>;
  /** Seite mit diesem Ziel-Keyword und gespeicherten SERPs. */
  serpPageId: string | null;
  /** Nur aus der Keyword-Recherche bekannt (noch nie bei Google gezeigt). */
  researchOnly: boolean;
}

export interface InsightPage {
  pageId: string | null;
  path: string;
  name: string;
  money: boolean;
  weeks: Array<WeekCell | null>;
}

export interface SiteWeek {
  clicks: number;
  impressions: number;
  position: number | null;
  /** Σ Gewicht × übliche Klickrate auf dem Platz (≈ erwartete Klicks pro Monat). */
  visibility: number;
  /** Keywords mit Platz in der Woche. */
  keywords: number;
  /** Anzahl Keywords auf Platz 1–3, 4–10, 11–20, 21–50, 51+. */
  distribution: [number, number, number, number, number];
}

export interface CompetitorDomain {
  domain: string;
  own: boolean;
  portal: boolean;
  /** Je Woche (Reihenfolge wie `weeks`); null = noch keine SERP-Daten in der Woche. */
  visibility: Array<number | null>;
  /** Keywords in den Top 5 je Woche. */
  keywords: Array<number | null>;
  /** Aktueller Stand: Keywords, in denen die Domain in den Top 5 steht (beste zuerst, gekürzt). */
  ranks: Array<{ keyword: string; pageId: string; rank: number; ownRank: number | null }>;
  /** Aktueller Stand: Keywords in den Top 5 und davon vor uns (ungekürzt). */
  current: number;
  ahead: number;
}

export interface SerpKeywordRow {
  pageId: string;
  path: string;
  keyword: string;
  volume: number | null;
  checkedAt: number;
  /** Unser Platz in der letzten Abfrage (Top 10, sonst null). */
  ownRank: number | null;
  /** Unser Platz etwa eine Woche vorher; undefined = keine ältere Abfrage. */
  ownRankBefore?: number | null;
  /** Domain auf Platz 1. */
  leader: string | null;
  /** Domains, die in jeder der letzten (bis zu drei) Abfragen in den Top 5 standen. */
  steady: string[];
  features: string[];
  snapshots: number;
}

export interface InsightEvent {
  at: number;
  endAt?: number | null;
  type: SeoEventType;
  title: string;
  /** Erster betroffener Pfad, `*` = ganze Website. */
  path: string;
}

export interface SeoInsights {
  computedAt: number;
  ownDomain: string;
  /** Vollständige Kalenderwochen, älteste zuerst. */
  weeks: InsightWeek[];
  site: SiteWeek[];
  keywords: InsightKeyword[];
  pages: InsightPage[];
  /** Erste Woche (Index in `weeks`) mit genügend SERP-Abfragen für die Konkurrenz-Sichtbarkeit. */
  serpFrom: number;
  competitors: CompetitorDomain[];
  serpKeywords: SerpKeywordRow[];
  events: InsightEvent[];
}

export interface SerpHistoryView {
  pageId: string;
  path: string;
  keyword: string;
  ownDomain: string;
  snapshots: Array<{
    at: number;
    keyword: string;
    ownRank: number | null;
    top: Array<{ rank: number; domain: string; url: string; title: string; portal: boolean }>;
    features: string[];
  }>;
}
