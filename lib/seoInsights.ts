/**
 * Wöchentliche SEO-Auswertung im Stil von Sistrix (ohne Server-Abhängigkeiten, auch im Browser
 * nutzbar): Kalenderwochen, Sichtbarkeit, Ranking-Verteilung, Gewinner/Verlierer und die
 * Sichtbarkeit der Konkurrenz aus den SERP-Abfragen.
 *
 * Sichtbarkeit = Σ Gewicht × übliche Klickrate auf dem Platz. Gewicht ist das Suchvolumen
 * (DataForSEO), sonst die Ø Impressionen pro Monat. Das Ergebnis entspricht grob den Klicks pro
 * Monat, die bei diesen Plätzen zu erwarten wären – es hängt an den Plätzen, nicht an der Saison.
 */

import { addDays, berlinDay, isoWeek, mondayOf, type DaySeries } from "@/lib/seoGscData";
import type { SerpSnapshot } from "@/lib/seoSerpDiff";
import type { CompetitorDomain, InsightKeyword, InsightWeek, SiteWeek, WeekCell } from "@/types/seo/SeoInsights";

/** Übliche Klickrate je Platz 1–10 (Mittel aus öffentlichen CTR-Studien, Desktop und Mobil). */
const CTR_TOP10 = [0.28, 0.16, 0.11, 0.08, 0.06, 0.045, 0.035, 0.03, 0.025, 0.02];
/** Höchstens so viele Wochen zurück. */
export const MAX_WEEKS = 26;
/** Platzgrenzen der Ranking-Verteilung. */
export const DISTRIBUTION = [
  { label: "Platz 1–3", max: 3 },
  { label: "Platz 4–10", max: 10 },
  { label: "Platz 11–20", max: 20 },
  { label: "Platz 21–50", max: 50 },
  { label: "Platz 51+", max: Infinity },
] as const;
/** Konkurrenz zählt nur in den Top 5 – so weit reichen die gespeicherten SERPs bis Dezember 2026. */
export const COMPETITOR_DEPTH = 5;
/** So viele Keywords je Domain werden mitgeliefert (bester Platz zuerst). */
const MAX_DOMAIN_RANKS = 60;
/** Ältere SERP-Abfragen gelten für eine Woche nicht mehr. */
const SERP_CARRY_DAYS = 14;
/** Ranking-URLs eines Keywords: eigene Seiten mit Impressionen in den letzten so vielen Wochen. */
export const TOP_URLS_WEEKS = 4;
/** Gewicht eines Keywords ohne Suchvolumen und ohne Impressionen (DataForSEO meldet unter 10 nichts). */
export const MIN_WEIGHT = 10;

function ctrAtRank(rank: number) {
  if (rank <= 10) return CTR_TOP10[rank - 1];
  if (rank <= 20) return 0.012 - ((rank - 11) / 9) * 0.006;
  if (rank <= 30) return 0.004 - ((rank - 21) / 9) * 0.002;
  if (rank <= 50) return 0.001;
  return 0;
}

/** Übliche Klickrate auf einem (auch gemittelten) Platz; zwischen ganzen Plätzen linear. */
export function ctrAt(position: number | null | undefined) {
  if (!position || position < 1) return 0;
  const lower = Math.floor(position);
  const share = position - lower;
  return ctrAtRank(lower) * (1 - share) + ctrAtRank(lower + 1) * share;
}

export const visibilityOf = (weight: number, position: number | null | undefined) => weight * ctrAt(position);

/** Kalenderwoche eines Tages; `provisionalFrom` = erster Tag, dessen Zahlen Google noch nachträgt. */
export function weekOf(date: string, provisionalFrom: string): InsightWeek {
  const from = mondayOf(date);
  const { year, week } = isoWeek(from);
  return { key: `${year}-W${String(week).padStart(2, "0")}`, label: `KW ${week}`, from, to: addDays(from, 6), provisional: addDays(from, 6) >= provisionalFrom };
}

/**
 * Vollständige Kalenderwochen zwischen erstem und letztem Tag mit Daten (älteste zuerst).
 * `provisionalFrom`: erster Tag, dessen Zahlen Google noch nachträgt.
 */
export function buildWeeks(firstDate: string, lastDate: string, provisionalFrom: string, maxWeeks = MAX_WEEKS): InsightWeek[] {
  const weeks: InsightWeek[] = [];
  // Erste volle Woche: Montag am oder nach dem ersten Tag
  let monday = mondayOf(firstDate) === firstDate ? firstDate : addDays(mondayOf(firstDate), 7);
  while (addDays(monday, 6) <= lastDate) {
    weeks.push(weekOf(monday, provisionalFrom));
    monday = addDays(monday, 7);
  }
  return weeks.slice(-maxWeeks);
}

/** Tageswerte auf Wochen verteilen (Position nach Impressionen gewichtet). */
export function weekCells(series: DaySeries | undefined, weeks: InsightWeek[]): Array<WeekCell | null> {
  const sums = weeks.map(() => ({ clicks: 0, impressions: 0, weighted: 0 }));
  if (!weeks.length) return [];
  const first = weeks[0].from;
  const last = weeks.at(-1)!.to;
  for (const [date, [clicks, impressions, , position]] of Object.entries(series ?? {})) {
    if (date < first || date > last) continue;
    const index = Math.floor((Date.parse(date) - Date.parse(first)) / (7 * 86_400_000));
    const sum = sums[index];
    if (!sum) continue;
    sum.clicks += clicks;
    sum.impressions += impressions;
    sum.weighted += position * impressions;
  }
  return sums.map((sum) => (sum.impressions ? [sum.clicks, sum.impressions, Math.round((sum.weighted / sum.impressions) * 10) / 10] : null));
}

/** Gewicht ohne Suchvolumen: Ø Impressionen pro Monat über alle Wochen. */
export function estimatedWeight(cells: Array<WeekCell | null>) {
  if (!cells.length) return 0;
  const impressions = cells.reduce((sum, cell) => sum + (cell?.[1] ?? 0), 0);
  return Math.round(((impressions / cells.length) * 52) / 12 * 10) / 10;
}

export function distributionBucket(position: number) {
  const rank = Math.max(1, Math.round(position));
  return DISTRIBUTION.findIndex((bucket) => rank <= bucket.max);
}

/** Sichtbarkeit, Keyword-Zahl und Ranking-Verteilung einer Woche aus den Keywords. */
export function keywordWeek(keywords: InsightKeyword[], index: number): Pick<SiteWeek, "visibility" | "keywords" | "distribution"> {
  const distribution: SiteWeek["distribution"] = [0, 0, 0, 0, 0];
  let visibility = 0;
  let count = 0;
  for (const keyword of keywords) {
    const cell = keyword.weeks[index];
    if (!cell) continue;
    count += 1;
    distribution[distributionBucket(cell[2])] += 1;
    visibility += visibilityOf(keyword.weight, cell[2]);
  }
  return { visibility: Math.round(visibility * 10) / 10, keywords: count, distribution };
}

/* ------------------------------------------------------------------ */
/* Vergleich zweier Wochen                                              */
/* ------------------------------------------------------------------ */

export type RankStatus = "neu" | "verloren" | "besser" | "schlechter" | "gleich" | "ohne";

export interface KeywordComparison {
  keyword: InsightKeyword;
  now: WeekCell | null;
  before: WeekCell | null;
  /** Gewonnene Plätze (positiv = besser), nur wenn in beiden Wochen gezeigt. */
  change: number | null;
  visibility: number;
  visibilityChange: number;
  status: RankStatus;
}

/** Ab so vielen Plätzen gilt eine Bewegung als Gewinn bzw. Verlust (GSC-Mittelwerte schwanken). */
export const MIN_RANK_CHANGE = 1;

export function compareKeyword(keyword: InsightKeyword, index: number, base: number): KeywordComparison {
  const now = keyword.weeks[index] ?? null;
  const before = base >= 0 ? keyword.weeks[base] ?? null : null;
  const visibility = now ? visibilityOf(keyword.weight, now[2]) : 0;
  const visibilityChange = visibility - (before ? visibilityOf(keyword.weight, before[2]) : 0);
  const change = now && before ? Math.round((before[2] - now[2]) * 10) / 10 : null;
  const status: RankStatus = now && before
    ? change! >= MIN_RANK_CHANGE ? "besser" : change! <= -MIN_RANK_CHANGE ? "schlechter" : "gleich"
    : now ? "neu" : before ? "verloren" : "ohne";
  return { keyword, now, before, change, visibility, visibilityChange, status };
}

/** Prozentuale Veränderung (null, wenn es vorher nichts gab). */
export const percentChange = (now: number, before: number) => (before ? (now - before) / before : null);

/* ------------------------------------------------------------------ */
/* Konkurrenz aus den SERP-Abfragen                                     */
/* ------------------------------------------------------------------ */

export interface SerpSeries {
  pageId: string;
  keyword: string;
  weight: number;
  snapshots: SerpSnapshot[];
}

/** Letzte Abfrage bis zum Ende der Woche (höchstens zwei Wochen alt) – mit dem aktuellen Keyword der Seite. */
export function snapshotForWeek(series: SerpSeries, week: InsightWeek) {
  const end = week.to;
  const oldest = addDays(end, -SERP_CARRY_DAYS);
  let found: SerpSnapshot | null = null;
  for (const snapshot of series.snapshots) {
    const day = berlinDay(snapshot.at);
    if (day > end || day < oldest || snapshot.keyword !== series.keyword) continue;
    if (!found || snapshot.at > found.at) found = snapshot;
  }
  return found;
}

const bestRanks = (snapshot: SerpSnapshot) => {
  const ranks = new Map<string, { rank: number; portal: boolean }>();
  for (const entry of snapshot.top) {
    if (entry.rank > COMPETITOR_DEPTH) continue;
    const known = ranks.get(entry.domain);
    if (!known || entry.rank < known.rank) ranks.set(entry.domain, { rank: entry.rank, portal: entry.portal });
  }
  return ranks;
};

/**
 * Sichtbarkeit jeder Domain in unseren Keywords je Woche (nur Top 5). `serpFrom` ist die erste
 * Woche, in der mindestens die Hälfte der abgefragten Keywords eine Abfrage hat.
 */
export function competitorVisibility(series: SerpSeries[], weeks: InsightWeek[], ownDomain: string, limit = 30) {
  const perWeek = weeks.map((week) => series.map((entry) => ({ entry, snapshot: snapshotForWeek(entry, week) })).filter((item) => item.snapshot));
  const coverage = perWeek.map((items) => items.length);
  const most = Math.max(0, ...coverage);
  const firstCovered = coverage.findIndex((count) => most > 0 && count >= most / 2);
  const serpFrom = firstCovered < 0 ? weeks.length : firstCovered;
  const domains = new Map<string, { portal: boolean; visibility: Array<number | null>; keywords: Array<number | null> }>();
  perWeek.forEach((items, index) => {
    if (index < serpFrom) return;
    for (const { entry, snapshot } of items) {
      for (const [domain, { rank, portal }] of bestRanks(snapshot!)) {
        const item = domains.get(domain) ?? { portal, visibility: weeks.map(() => null), keywords: weeks.map(() => null) };
        item.visibility[index] = (item.visibility[index] ?? 0) + visibilityOf(entry.weight, rank);
        item.keywords[index] = (item.keywords[index] ?? 0) + 1;
        domains.set(domain, item);
      }
    }
  });
  // Wochen mit Daten, in denen eine Domain fehlt, zählen als 0 (nicht als Lücke)
  for (const item of domains.values()) {
    for (let index = serpFrom; index < weeks.length; index += 1) {
      if (!perWeek[index].length) continue;
      item.visibility[index] = Math.round((item.visibility[index] ?? 0) * 10) / 10;
      item.keywords[index] ??= 0;
    }
  }
  const latest = weeks.length - 1;
  const current = series.map((entry) => ({ entry, snapshot: entry.snapshots.filter((snapshot) => snapshot.keyword === entry.keyword).at(-1) ?? null }));
  const ranksOf = (domain: string) =>
    current.flatMap(({ entry, snapshot }) => {
      const rank = snapshot ? bestRanks(snapshot).get(domain)?.rank : undefined;
      return rank ? [{ keyword: entry.keyword, pageId: entry.pageId, rank, ownRank: snapshot!.ownRank }] : [];
    }).sort((left, right) => left.rank - right.rank);
  const sorted = [...domains.entries()].sort(([, left], [, right]) => (right.visibility[latest] ?? 0) - (left.visibility[latest] ?? 0));
  const chosen = sorted.slice(0, limit);
  if (!chosen.some(([domain]) => domain === ownDomain)) {
    const own = sorted.find(([domain]) => domain === ownDomain);
    chosen.push(own ?? [ownDomain, { portal: false, visibility: weeks.map((_, index) => (index >= serpFrom && perWeek[index].length ? 0 : null)), keywords: weeks.map((_, index) => (index >= serpFrom && perWeek[index].length ? 0 : null)) }]);
  }
  const competitors: CompetitorDomain[] = chosen.map(([domain, item]) => {
    const ranks = ranksOf(domain);
    const ahead = domain === ownDomain ? 0 : ranks.filter((rank) => rank.ownRank === null || rank.rank < rank.ownRank).length;
    return { domain, own: domain === ownDomain, portal: item.portal, visibility: item.visibility, keywords: item.keywords, ranks: ranks.slice(0, MAX_DOMAIN_RANKS), current: ranks.length, ahead };
  });
  return { serpFrom, competitors };
}

/** Abfrage, die dem Zeitpunkt `at` minus `days` am nächsten liegt (mindestens 4 Tage älter). */
export function snapshotBefore<T extends { at: number }>(snapshots: T[], at: number, days = 7): T | null {
  const target = at - days * 86_400_000;
  let found: T | null = null;
  for (const snapshot of snapshots) {
    if (snapshot.at > at - 4 * 86_400_000) continue;
    if (!found || Math.abs(snapshot.at - target) < Math.abs(found.at - target)) found = snapshot;
  }
  return found;
}
