import { isMoneyPage } from "@/lib/seoIntent";
import { unreadByGoogle } from "@/lib/seoPageDiagnosis";
import type { SeoCenterPage, SeoGscTotals, SeoKeywordRow } from "@/types/seo/SeoCenter";
import type { SeoMoneyLoopVerdict } from "@/types/seo/SeoMoneyLoop";

export type MoneyCandidate = { pageId: string; path: string; keyword: string; priority: number; reason: string };

type CandidatePage = Pick<SeoCenterPage, "id" | "path" | "pageType" | "keyword" | "editable" | "inSitemap" | "score" | "lastAuditId" | "rankHistory" | "gsc" | "index">;

/** Positionsverlust laut Rank-Tracking (positiv = schlechter geworden), null ohne Vergleich. */
export function rankDrop(history: SeoCenterPage["rankHistory"]) {
  const ranked = [...(history ?? [])].sort((left, right) => left.checkedAt - right.checkedAt);
  if (ranked.length < 2) return null;
  const last = ranked.at(-1)!.rank;
  const before = ranked.at(-2)!.rank;
  if (before === null) return null;
  // aus den Top 100 gefallen zählt wie Platz 101
  return (last ?? 101) - before;
}

/**
 * Wählt die Money Pages, deren Überarbeitung am meisten Anfragen verspricht:
 * Kaufabsicht-Anfragen auf Platz 4–30 (knapp vor Seite 1 bzw. am unteren Ende),
 * Positionsverluste, schwache Scores und noch nie analysierte Seiten.
 * Seiten, deren letzte Fassung Google noch nicht gelesen hat, bleiben unangetastet – ein weiterer
 * Umbau wäre wirkungslos und die Erfolgskontrolle würde die alte Fassung messen.
 * Seiten aus `blockedPageIds` (kürzlich geändert, Erfolgskontrolle läuft) bleiben unangetastet.
 */
export function selectMoneyCandidates(
  pages: CandidatePage[],
  rows: Array<Pick<SeoKeywordRow, "path" | "intent" | "impressions" | "position">>,
  options: {
    limit: number;
    blockedPageIds: Set<string>;
    /** Mögliche Mehr-Klicks je Seite aus der Chancen-Analyse (Search Console + Suchvolumen). */
    potential?: Map<string, { clicks: number; reason: string }>;
  },
): MoneyCandidate[] {
  // Impressionen mit Kaufabsicht je Seite, die knapp unter den Top 3 hängen
  const demand = new Map<string, number>();
  rows.forEach((row) => {
    if (row.intent !== "money" || !row.path || row.position === null || row.position < 4 || row.position > 30) return;
    demand.set(row.path, (demand.get(row.path) ?? 0) + row.impressions);
  });

  return pages
    .filter((page) => isMoneyPage(page) && page.editable && page.inSitemap && page.keyword && !options.blockedPageIds.has(page.id) && !unreadByGoogle(page.index))
    .map((page) => {
      const reasons: string[] = [];
      let priority = 0;
      const impressions = demand.get(page.path) ?? 0;
      if (impressions) {
        // Nachfrage zählt am meisten: hier suchen echte Kunden
        priority += Math.min(100, impressions * 2);
        reasons.push(`${impressions} Impressionen mit Kaufabsicht auf Platz 4–30`);
      }
      const potential = options.potential?.get(page.id);
      if (potential && potential.clicks >= 0.5) {
        // Erwartete Mehr-Klicks sind der beste Maßstab für Umsatz
        priority += Math.min(150, potential.clicks * 6);
        reasons.push(`+${potential.clicks.toLocaleString("de-DE")} Klicks/Monat möglich: ${potential.reason}`);
      }
      // Verluste zeigt die Search Console (steckt in potential); der SERP-Einzeltest zählt nur ohne GSC-Daten
      const drop = page.gsc?.impressions ? null : rankDrop(page.rankHistory);
      if (drop !== null && drop >= 3) {
        priority += Math.min(60, 20 + drop * 3);
        reasons.push(`${drop} Plätze verloren`);
      }
      if (!page.lastAuditId) {
        priority += 40;
        reasons.push("noch nie analysiert");
      } else if (page.score !== null && page.score < 70) {
        priority += 70 - page.score;
        reasons.push(`Score ${page.score}`);
      }
      return { pageId: page.id, path: page.path, keyword: page.keyword, priority, reason: reasons.join(" · ") };
    })
    .filter((candidate) => candidate.priority > 0)
    .sort((left, right) => right.priority - left.priority)
    .slice(0, Math.max(0, options.limit));
}

/**
 * Erfolgskontrolle: Search-Console-Werte vorher/nachher (je 30 Tage).
 * "worse" nur bei klarer Verschlechterung, damit normale Schwankungen nichts zurückdrehen.
 */
export function evaluateMoneyChange(baseline: SeoGscTotals, current: SeoGscTotals): { verdict: Exclude<SeoMoneyLoopVerdict, "pending" | "reverted" | "unchanged">; detail: string } {
  const positionText = (value: number | null) => (value === null ? "–" : value.toLocaleString("de-DE"));
  const detail = `Position ${positionText(baseline.position)} → ${positionText(current.position)}, Impressionen ${baseline.impressions} → ${current.impressions}, Klicks ${baseline.clicks} → ${current.clicks}`;
  if (baseline.impressions < 10 && current.impressions < 10) return { verdict: "neutral", detail: `${detail} (zu wenig Daten)` };

  const positionDelta = baseline.position !== null && current.position !== null ? current.position - baseline.position : null;
  const impressionRatio = baseline.impressions ? current.impressions / baseline.impressions : Infinity;
  const clicksLost = baseline.clicks >= 4 && current.clicks <= baseline.clicks / 2;
  const vanished = baseline.impressions >= 20 && current.impressions <= baseline.impressions * 0.3;

  if (vanished || clicksLost || (positionDelta !== null && positionDelta > 3 && impressionRatio < 1)) return { verdict: "worse", detail };
  if (current.clicks > baseline.clicks || (positionDelta !== null && positionDelta <= -1) || impressionRatio >= 1.2) return { verdict: "improved", detail };
  return { verdict: "neutral", detail };
}
