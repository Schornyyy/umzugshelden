import type { CityServiceKey } from "@/types/city/CityServicePage";

/**
 * Sichtbarkeit eines recherchierten Keywords:
 * top = Top 3 · visible = Seite 1 · weak = Impressionen, aber hinter Platz 10 ·
 * invisible = passende Seite vorhanden, Google zeigt sie aber nicht · missing = keine passende Seite.
 */
export type SeoResearchStatus = "top" | "visible" | "weak" | "invisible" | "missing";

/** synonym = gehört als Nebenkeyword auf die bestehende Leistungsseite · own = eigenes Thema (eigene Seiten sinnvoll). */
export type SeoResearchRole = "synonym" | "own";

export interface SeoResearchRow {
  keyword: string;
  /** Begriffs-Familie, z. B. „haushaltsauflösung“. */
  term: string;
  serviceKey: CityServiceKey;
  city: string | null;
  /** Ø Suchen pro Monat (Google Ads, Deutschland); null = unter 10. */
  volume: number | null;
  cpc: number | null;
  competition: "LOW" | "MEDIUM" | "HIGH" | null;
  /** Letzte 3 Monate im Vergleich zum 12-Monats-Schnitt (0,2 = +20 %). */
  trend: number | null;
  /** Suchen je Monat der letzten 12 Monate, ältester zuerst (ab Recherchen von Ende 2026). */
  monthly?: number[];
  /** Search Console, letzte 28 Tage (genau diese Anfrage). */
  impressions: number;
  clicks: number;
  position: number | null;
  /** Seite, die für das Keyword zuständig ist. */
  pageId: string | null;
  pagePath: string | null;
  /** exact = Ziel-Keyword deckt es ab · service = Leistungsseite des Ortes (Nebenkeyword). */
  pageMatch: "exact" | "service" | null;
  status: SeoResearchStatus;
  /** grid = Leistung × Ort · idea = Vorschlag aus dem Google-Keyword-Planer · gsc = echte Suchanfrage. */
  source: "grid" | "idea" | "gsc";
}

export interface SeoResearchTerm {
  term: string;
  label: string;
  serviceKey: CityServiceKey;
  role: SeoResearchRole;
  /** Summe der Suchen pro Monat über alle Orte. */
  volume: number;
  keywords: number;
  /** Nach Suchvolumen gewichteter Klickpreis. */
  cpc: number | null;
  /** Seiten, deren Ziel-Keyword zu dieser Familie gehört. */
  dedicatedPages: number;
  /** Anteil des Suchvolumens, für das wir auf Seite 1 stehen (0–1). */
  visibleShare: number;
  topCities: Array<{ city: string; volume: number }>;
}

export interface SeoKeywordResearch {
  generatedAt: number;
  version: number;
  /** Abgefragte Keywords und Kosten des Laufs (DataForSEO). */
  checked: number;
  cost: number;
  rows: SeoResearchRow[];
  terms: SeoResearchTerm[];
}

export interface PageKeywordRow {
  keyword: string;
  volume: number | null;
  monthly: number[];
  cpc: number | null;
  intent: "money" | "info" | "brand";
  /** Search Console, letzte 28 vollständige Tage. */
  position: number | null;
  impressions: number;
  clicks: number;
  /** Die eine Seite, der das Keyword gehört (null = Lücke). */
  ownerPageId: string | null;
  ownerPath: string | null;
}

export interface PageKeywords {
  rows: PageKeywordRow[];
  /** Nachfrage ohne passende Seite. */
  gaps: string[];
  /** Keywords, um die sich mehrere eigene Seiten bemühen. */
  doubles: Array<{ keyword: string; paths: string[] }>;
  lastRunAt: number | null;
  lastCost: number | null;
  monthlyResearchAt: number | null;
}
