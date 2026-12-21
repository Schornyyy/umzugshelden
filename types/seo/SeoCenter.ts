import type { SeoPageMetrics } from "@/types/city/SeoAnalysis";

export type SeoPageType =
  | "home"
  | "static"
  | "blog"
  | "stadt"
  | "stadt-service"
  | "seo-landing"
  | "projekt";

export type SeoKeywordSource = "rule" | "ai" | "manual" | "autopilot";

/** Eine Seite aus der Sitemap mit ihrem Ziel-Keyword. */
export interface SeoCenterPage {
  id: string;
  ownerId: string;
  url: string;
  path: string;
  pageType: SeoPageType;
  keyword: string;
  keywordSource: SeoKeywordSource;
  /** Ort, aus dessen Sicht Google abgefragt wird (Stadtseiten: die Stadt). */
  locationName: string;
  locationCoordinate: string;
  /** Kann die KI hier direkt ändern? (statische Seiten liegen im Code) */
  editable: boolean;
  inSitemap: boolean;
  lastAuditId: string | null;
  lastAuditAt: number | null;
  score: number | null;
  rank: number | null;
  rankHistory: Array<{ checkedAt: number; rank: number | null }>;
  rankCheckedAt: number | null;
  openIssues: number;
  /** Google-Search-Console-Werte der letzten 30 Tage. */
  gsc?: SeoGscTotals & { updatedAt: number };
  /** Ist die Seite im Google-Index und kennt Google die aktuelle Fassung? */
  index?: SeoIndexStatus;
  createdAt: number;
  updatedAt: number;
}

/** Ergebnis der URL-Prüfung in der Search Console. */
export interface SeoIndexStatus {
  indexed: boolean;
  /** Statustext von Google, z. B. „Gefunden – zurzeit nicht indexiert“. */
  coverage: string;
  /** Letzter Besuch von Google; null = Seite wurde nie gelesen. */
  lastCrawlAt: number | null;
  /** Von Google gewählte Hauptadresse (Pfad, bei fremder Domain die volle URL). */
  googleCanonical: string | null;
  /** Letzte Änderung der Inhalte zum Zeitpunkt der Prüfung. */
  contentUpdatedAt: number | null;
  checkedAt: number;
}

/** Google-Platz: Search Console, ersatzweise die SERP-Einzelabfrage. */
export interface SeoPagePosition {
  value: number | null;
  source: "gsc" | "serp" | null;
  impressions: number;
}

export interface SeoDiagnosisFinding {
  source: "Google-Index" | "Search Console" | "Top 5" | "Google Maps";
  severity: "hoch" | "mittel" | "niedrig";
  problem: string;
  evidence: string;
  fix: string;
}

/** Was an der Seite schlecht ist – belegt aus Index, Search Console, Top 5 und Maps. */
export interface SeoPageDiagnosis {
  position: SeoPagePosition;
  index: SeoIndexStatus | null;
  findings: SeoDiagnosisFinding[];
  /** Grund, warum ein weiterer Umbau gerade nichts bringt (Google kennt die letzte Fassung nicht). */
  rewriteBlockedReason: string | null;
}

export interface SeoGscTotals {
  clicks: number;
  impressions: number;
  ctr: number;
  position: number | null;
}

export interface SeoGscDay extends SeoGscTotals {
  date: string;
}

export interface SeoScoreDay {
  date: string;
  score: number | null;
  audited: number;
}

/** Verlauf der letzten 30 Tage: Google (Search Console) und Plattform-Score. */
export interface SeoPerformance {
  generatedAt: number;
  startDate: string;
  endDate: string;
  gsc:
    | { status: "ok"; daily: SeoGscDay[]; totals: SeoGscTotals; previousTotals: SeoGscTotals }
    | { status: "setup" | "error"; message: string; steps: string[] };
  platform: { daily: SeoScoreDay[]; current: number | null; previous: number | null };
}

export interface SeoSerpResult {
  rank: number;
  domain: string;
  /** Aus dem Google-Breadcrumb rekonstruiert (Google liefert nur Weiterleitungs-Links). */
  url: string;
  urlIsExact: boolean;
  /** Google-Weiterleitung (goto), falls die echte URL nicht bekannt ist. */
  redirectUrl?: string;
  title: string;
  description: string;
  isOwn: boolean;
}

export interface SeoMapsResult {
  rank: number;
  title: string;
  domain: string;
  rating: number | null;
  reviews: number;
  category: string;
  address: string;
  isOwn: boolean;
  /** Ab Analysen mit Maps-Diagnose verfügbar. */
  latitude?: number | null;
  longitude?: number | null;
  city?: string;
  photos?: number;
  claimed?: boolean;
  additionalCategories?: string[];
}

/** Unser Google-Unternehmensprofil, wie Google Maps es zeigt. */
export interface SeoMapsProfile {
  title: string;
  category: string;
  additionalCategories: string[];
  rating: number | null;
  reviews: number;
  photos: number;
  claimed: boolean;
  latitude: number;
  longitude: number;
  /** "maps" = aus Google Maps, "fallback" = Firmenadresse (Profil nicht gefunden). */
  source: "maps" | "fallback";
  fetchedAt: number;
}

export type SeoMapsFactor = "Entfernung" | "Bewertungen" | "Sterne" | "Kategorie" | "Fotos" | "Konkurrenz vor Ort" | "Profil";

/** Warum wir in Google Maps für einen Ort (nicht) sichtbar sind. */
export interface SeoMapsDiagnosis {
  keyword: string;
  visible: boolean;
  ownRank: number | null;
  /** Entfernung unseres Profil-Standorts zum Ortszentrum. */
  distanceKm: number;
  top3: { avgDistanceKm: number | null; medianReviews: number; avgRating: number | null; medianPhotos: number | null; categories: string[] };
  localCompetitors: number;
  reasons: Array<{ factor: SeoMapsFactor; severity: "hoch" | "mittel" | "niedrig"; text: string }>;
  actions: string[];
}

export type SeoFixType = "meta" | "content" | "faq" | "manual";

export interface SeoIssue {
  id: string;
  priority: "hoch" | "mittel" | "niedrig";
  area: string;
  finding: string;
  action: string;
  fix: SeoFixType;
  appliedAt?: number;
}

/** Inhalts- und Struktursignale einer Seite (für den Wettbewerbsvergleich). */
export interface SeoContentFeatures {
  faq: boolean;
  pricing: boolean;
  tables: number;
  lists: number;
  videos: number;
  forms: number;
  phoneLinks: number;
  reviews: boolean;
  /** Ø Wörter je Satz im Hauptinhalt (Lesbarkeit). */
  avgSentenceWords: number;
  mainWords: number;
  keywordInTitle: boolean;
  keywordInH1: boolean;
  keywordInUrl: boolean;
  /** Vorkommen aller Keyword-Wörter je 100 Wörter Hauptinhalt. */
  keywordDensity: number;
}

export interface SeoCompetitorProfile {
  rank: number | null;
  domain: string;
  url: string;
  title: string;
  h1: string;
  outline: string[];
  wordCount: number;
  h2Count: number;
  images: number;
  internalLinks: number;
  schemaTypes: string[];
  technicalScore: number;
  features: SeoContentFeatures;
}

/** WDF*IDF-ähnliche Termanalyse über die Top 5. */
export interface SeoTermInsight {
  term: string;
  /** In wie vielen der Top-Seiten der Begriff vorkommt. */
  coverage: number;
  competitorWeight: number;
  ownWeight: number;
  status: "fehlt" | "zu wenig" | "ok" | "zu viel";
}

export interface SeoCompetitorAnalysis {
  analyzedAt: number;
  own: SeoCompetitorProfile | null;
  competitors: SeoCompetitorProfile[];
  /** Top-10-Treffer, die nicht ausgewertet wurden (mit Grund). */
  skipped?: Array<{ rank: number; domain: string; reason: string }>;
  terms: SeoTermInsight[];
}

export type SeoPlanAction = "behalten" | "überarbeiten" | "entfernen" | "neu";

export interface SeoAiReport {
  score: number;
  /** Teilbewertungen wie in einem SEO-Optimizer (0–100). */
  subScores?: { content: number; relevance: number; technical: number; local: number; conversion: number };
  /** Was macht jede Top-Seite besser als wir? */
  competitorInsights?: Array<{ domain: string; rank: number | null; strengths: string[] }>;
  ourStrengths?: string[];
  topicCoverage?: Array<{ topic: string; competitors: number; covered: boolean; note: string }>;
  /** Block-für-Block-Plan für unsere Seite (Pagebuilder). */
  optimizationPlan?: Array<{ action: SeoPlanAction; blockId: string | null; target: string; reason: string }>;
  summary: string;
  searchIntent: string;
  issues: SeoIssue[];
  recommendedTitle: string;
  recommendedMetaDescription: string;
  recommendedH1: string;
  contentGaps: Array<{ heading: string; brief: string }>;
  faqSuggestions: Array<{ question: string; answer: string }>;
  localSeo: string[];
}

export interface SeoCenterAudit {
  id: string;
  ownerId: string;
  pageId: string;
  path: string;
  keyword: string;
  locationName: string;
  ownRank: number | null;
  ownRankedUrl: string | null;
  serp: SeoSerpResult[];
  serpFeatures: string[];
  maps: SeoMapsResult[] | null;
  ownMapsRank: number | null;
  mapsKeyword?: string;
  mapsDiagnosis?: SeoMapsDiagnosis;
  ownMetrics: SeoPageMetrics | null;
  competitorAnalysis?: SeoCompetitorAnalysis;
  competitorMetrics: Array<SeoPageMetrics & { rank: number }>;
  report: SeoAiReport;
  /** Belegte Diagnose (Index, Search Console, Top 5, Maps) – Grundlage für KI-Bericht und Umbau. */
  diagnosis?: SeoPageDiagnosis;
  /** Echte Suchanfragen aus der Search Console, die in Analyse und Umbau eingeflossen sind. */
  searchQueries?: SeoPageSearchQuery[];
  /** Haupt- und Nebenkeywords mit Suchvolumen (Google Ads) aus der Keyword-Recherche. */
  researchKeywords?: SeoPageResearchKeyword[];
  metaAppliedAt?: number;
  contentAppliedAt?: number;
  /** Ergebnis der KI-Neustrukturierung (Backup in seoCenterRewrites). */
  rewrite?: SeoRewriteSummary;
  costUsd: number;
  createdAt: number;
}

export interface SeoRewriteSummary {
  appliedAt: number;
  updated: number;
  added: number;
  removed: number;
  changes: Array<{ op: "update" | "add" | "remove"; blockId: string; type: string; heading: string; reason: string }>;
  undoneAt?: number;
}

export type SeoRunMode = "audit" | "apply";

export interface SeoCenterRun {
  /** audit = nur analysieren · apply = analysieren und KI-Vorschläge automatisch umsetzen */
  mode: SeoRunMode;
  status: "running" | "stopped" | "completed";
  total: number;
  /** Anzahl fertig bearbeiteter Seiten. */
  cursor: number;
  stats: { audited: number; applied: number; skipped: number; failed: number };
  /** Seiten, die gerade von Workern bearbeitet werden. */
  active: Array<{ pageId: string; path: string; actions: string[] }>;
  results: Array<{
    pageId: string;
    path: string;
    status: "audited" | "applied" | "skipped" | "failed";
    score?: number;
    scoreBefore?: number | null;
    rank?: number | null;
    detail?: string;
    error?: string;
    finishedAt: number;
  }>;
  lastError: string | null;
  startedAt: number;
  finishedAt: number | null;
}

export interface SeoSiteSummary {
  generatedAt: number;
  pages: number;
  audited: number;
  averageScore: number | null;
  rankDistribution: { top3: number; top10: number; top30: number; notRanked: number; unknown: number };
  quickWins: Array<{ pageId: string; path: string; keyword: string; rank: number; score: number | null }>;
  competitorDomains: Array<{ domain: string; appearances: number; bestRank: number }>;
  cannibalization: Array<{ keyword: string; paths: string[] }>;
  mapsVisibility: {
    checked: number;
    visible: number;
    avgOwnRating: number | null;
    ownReviews: number | null;
    profile?: SeoMapsProfile | null;
    /** Sichtbarkeit nach Entfernung vom Profil-Standort – zeigt den wichtigsten Faktor. */
    byDistance?: Array<{ label: string; checked: number; visible: number }>;
    topReasons?: Array<{ factor: SeoMapsFactor; count: number }>;
    notVisible?: Array<{ pageId: string; path: string; location: string; distanceKm: number; reason: string }>;
  };
  topIssues: Array<{ area: string; count: number }>;
  aiSummary: string;
  priorities: string[];
}

/** Eine Suchanfrage aus der Search Console mit Vergleich zum Vorzeitraum. */
export interface SeoKeywordRow {
  query: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number | null;
  previousClicks: number;
  previousImpressions: number;
  previousPosition: number | null;
  /** Seite mit den meisten Impressionen für diese Anfrage. */
  path: string | null;
  /** Anzahl eigener Seiten mit Impressionen (≥ 2 = mögliche Kannibalisierung). */
  pageCount: number;
  /** SEO-Center-Seite, deren Ziel-Keyword die Anfrage abdeckt. */
  targetPageId: string | null;
  brand: boolean;
  /** money = direkte Kaufabsicht, info = Informationssuche, brand = Markensuche. */
  intent: "money" | "info" | "brand";
  /** Nennt einen Ort aus dem Einsatzgebiet (oder „in der Nähe“). */
  local: boolean;
}

/** Keyword mit Suchvolumen, das eine Seite (mit) abdecken soll. */
export interface SeoPageResearchKeyword {
  keyword: string;
  volume: number | null;
  cpc: number | null;
  position: number | null;
  /** true = Ziel-Keyword der Seite deckt es ab; false = Nebenkeyword (Synonym der Leistung im Ort). */
  exact: boolean;
}

/** Suchanfrage aus der Search Console, für die eine Seite optimiert wird. */
export interface SeoPageSearchQuery {
  query: string;
  impressions: number;
  clicks: number;
  position: number | null;
  previousPosition: number | null;
  intent: "money" | "info";
  /** Das Ziel-Keyword der Seite deckt die Anfrage ab (sonst zeigt Google die Seite nur dafür). */
  matchesKeyword: boolean;
  /** Eigene Seite, die derzeit die meisten Impressionen erhält, falls es eine andere ist. */
  otherPagePath: string | null;
}

export interface SeoKeywordReport {
  generatedAt: number;
  startDate: string;
  endDate: string;
  days: number;
  version: number;
  rows: SeoKeywordRow[];
}
