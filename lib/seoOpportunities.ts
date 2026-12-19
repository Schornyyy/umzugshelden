import { isMoneyPage } from "@/lib/seoIntent";
import { normalizeKeyword, pageForKeyword, RESEARCH_TERMS } from "@/lib/seoKeywordResearchPlan";
import type { SeoCenterPage, SeoKeywordRow } from "@/types/seo/SeoCenter";
import type { SeoKeywordResearch, SeoResearchRow } from "@/types/seo/SeoKeywordResearch";
import type { SeoOpportunity, SeoOpportunityEvidence, SeoOpportunityKind, SeoOpportunitySummary } from "@/types/seo/SeoOpportunity";

/** Typische Klickrate je Google-Position (organisch, lokal, Desktop + Mobil gemittelt). */
const CTR_BY_POSITION = [0, 0.28, 0.16, 0.11, 0.08, 0.06, 0.05, 0.04, 0.03, 0.025, 0.02];

export function expectedCtr(position: number | null) {
  if (position === null) return 0;
  const rounded = Math.max(1, Math.round(position));
  if (rounded <= 10) return CTR_BY_POSITION[rounded];
  if (rounded <= 20) return 0.01;
  if (rounded <= 30) return 0.003;
  return 0;
}

/** Ziel ist Platz 3 – realistisch für lokale Money Pages. */
const TARGET_CTR = expectedCtr(3);

/** Zusätzliche Klicks pro Monat, wenn die Anfrage von `position` in die Top 3 kommt. */
export function clickGain(demand: number, position: number | null) {
  return demand * Math.max(0, TARGET_CTR - expectedCtr(position));
}

const PRIORITY: SeoOpportunityKind[] = ["lost", "striking", "ctr", "cannibal", "demand", "weak"];
const round = (value: number, digits = 0) => Math.round(value * 10 ** digits) / 10 ** digits;
const decimal = (value: number) => value.toLocaleString("de-DE", { maximumFractionDigits: 1 });

type Evidence = SeoOpportunityEvidence & { pageCount: number; rankingPath: string | null; previousImpressions: number };
type PageLike = SeoCenterPage;

/** Zuständige Seite einer Suchanfrage: Zielseite laut Keyword, sonst Leistungsseite des Ortes, sonst die rankende Seite. */
function assignQuery(row: SeoKeywordRow, pages: PageLike[], byId: Map<string, PageLike>, byPath: Map<string, PageLike>, cities: string[]) {
  if (row.targetPageId) return byId.get(row.targetPageId) ?? null;
  return pageForKeyword(row.query, pages, cities)?.page ?? (row.path ? byPath.get(row.path) ?? null : null);
}

/** Themen ohne eigene Seiten werden als neues Thema geführt – nicht zusätzlich als Nebenkeyword der Leistungsseite. */
function newTopicTerms(research: SeoKeywordResearch | null) {
  return new Set((research?.terms ?? []).filter((term) => term.role === "own" && term.dedicatedPages === 0).map((term) => term.term));
}

function reasonsFor(page: PageLike, evidence: Evidence[]) {
  const reasons: Array<{ kind: SeoOpportunityKind; text: string }> = [];
  const quoted = (entry: Evidence) => `„${entry.keyword}“`;
  const lost = evidence.find(
    (entry) =>
      (entry.position !== null && entry.previousPosition !== null && entry.position - entry.previousPosition >= 3 && entry.impressions >= 5) ||
      (entry.previousPosition !== null && entry.position === null && entry.previousImpressions >= 5),
  );
  if (lost) reasons.push({ kind: "lost", text: `${quoted(lost)} ist von Platz ${decimal(lost.previousPosition!)} ${lost.position === null ? "verschwunden" : `auf ${decimal(lost.position)} gefallen`}.` });
  const striking = evidence.filter((entry) => entry.position !== null && entry.position > 3 && entry.position <= 20 && Math.max(entry.volume ?? 0, entry.impressions) >= 5);
  if (striking.length) {
    const best = striking.sort((left, right) => Math.max(right.volume ?? 0, right.impressions) - Math.max(left.volume ?? 0, left.impressions))[0];
    reasons.push({ kind: "striking", text: `${quoted(best)} steht auf Platz ${decimal(best.position!)}${striking.length > 1 ? ` (+${striking.length - 1} weitere Anfragen auf Platz 4–20)` : ""} – knapp vor den Top 3.` });
  }
  const ctr = evidence.find((entry) => entry.position !== null && entry.position <= 5 && entry.impressions >= 30 && entry.clicks / entry.impressions < expectedCtr(entry.position) / 2);
  if (ctr) reasons.push({ kind: "ctr", text: `${quoted(ctr)}: ${ctr.impressions} Impressionen auf Platz ${decimal(ctr.position!)}, aber nur ${ctr.clicks} Klicks – Title und Description überzeugen nicht.` });
  const cannibal = evidence.find((entry) => entry.pageCount >= 2 && entry.rankingPath && entry.rankingPath !== page.path && entry.impressions >= 3);
  if (cannibal) reasons.push({ kind: "cannibal", text: `${quoted(cannibal)} landet bisher auf ${cannibal.rankingPath} statt auf dieser Seite.` });
  const hidden = evidence.filter((entry) => entry.position === null && !entry.impressions && (entry.volume ?? 0) >= 20);
  if (hidden.length) {
    const volume = hidden.reduce((sum, entry) => sum + (entry.volume ?? 0), 0);
    reasons.push({ kind: "demand", text: `${hidden.slice(0, 2).map(quoted).join(", ")}${hidden.length > 2 ? ` und ${hidden.length - 2} weitere` : ""}: ${volume} Suchen pro Monat, Google zeigt die Seite dafür nicht.` });
  }
  if (page.score !== null && page.score < 65) reasons.push({ kind: "weak", text: `SEO-Score nur ${page.score} von 100 – Inhalt und Ausrichtung schwächer als die Konkurrenz.` });
  return reasons.sort((left, right) => PRIORITY.indexOf(left.kind) - PRIORITY.indexOf(right.kind));
}

/**
 * Alle Chancen nach Wirkung: je Money Page eine Chance (Search Console + Suchvolumen), dazu neue
 * Themen ohne eigene Seiten und Anfragen ohne passende Seite.
 */
export function buildSeoOpportunities(input: { pages: SeoCenterPage[]; keywordRows: SeoKeywordRow[]; research: SeoKeywordResearch | null; cities: string[] }): SeoOpportunitySummary {
  const pages = input.pages.filter((page) => page.inSitemap);
  const byId = new Map(pages.map((page) => [page.id, page]));
  const byPath = new Map(pages.map((page) => [page.path, page]));
  const skipTerms = newTopicTerms(input.research);
  const evidenceByPage = new Map<string, Map<string, Evidence>>();
  const gapRows: SeoKeywordRow[] = [];

  const add = (pageId: string, entry: Evidence) => {
    const entries = evidenceByPage.get(pageId) ?? new Map<string, Evidence>();
    const key = normalizeKeyword(entry.keyword);
    const existing = entries.get(key);
    entries.set(key, existing ? { ...existing, volume: existing.volume ?? entry.volume, cpc: existing.cpc ?? entry.cpc } : entry);
    evidenceByPage.set(pageId, entries);
  };

  input.keywordRows
    .filter((row) => row.intent === "money" && (row.impressions > 0 || row.previousImpressions > 0))
    .forEach((row) => {
      const page = assignQuery(row, pages, byId, byPath, input.cities);
      if (!page) {
        if (row.local && row.impressions >= 3) gapRows.push(row);
        return;
      }
      add(page.id, { keyword: row.query, volume: null, impressions: row.impressions, clicks: row.clicks, position: row.position, previousPosition: row.previousPosition, cpc: null, pageCount: row.pageCount, rankingPath: row.path, previousImpressions: row.previousImpressions });
    });
  // Recherche ergänzt Suchvolumen und Klickpreis – auch für Keywords ohne Impressionen
  (input.research?.rows ?? []).forEach((row: SeoResearchRow) => {
    if (!row.pageId || skipTerms.has(row.term)) return;
    add(row.pageId, { keyword: row.keyword, volume: row.volume, impressions: row.impressions, clicks: row.clicks, position: row.position, previousPosition: null, cpc: row.cpc, pageCount: 0, rankingPath: null, previousImpressions: 0 });
  });

  const opportunities: SeoOpportunity[] = [];
  evidenceByPage.forEach((entries, pageId) => {
    const page = byId.get(pageId);
    if (!page || !isMoneyPage(page)) return;
    const evidence = [...entries.values()];
    const gains = evidence.map((entry) => clickGain(Math.max(entry.volume ?? 0, entry.impressions), entry.position));
    const potentialClicks = gains.reduce((sum, value) => sum + value, 0);
    const reasons = reasonsFor(page, evidence);
    const urgent = reasons.some((reason) => reason.kind === "lost" || reason.kind === "ctr" || reason.kind === "cannibal");
    if (!reasons.length || (potentialClicks < 0.5 && !urgent)) return;
    opportunities.push({
      id: `page:${page.id}`,
      kind: reasons[0].kind,
      title: page.keyword,
      summary: reasons[0].text,
      reasons,
      potentialClicks: round(potentialClicks, 1),
      valueEur: round(evidence.reduce((sum, entry, index) => sum + gains[index] * (entry.cpc ?? 0), 0)),
      demand: Math.round(evidence.reduce((sum, entry) => sum + Math.max(entry.volume ?? 0, entry.impressions), 0)),
      pageId: page.id,
      path: page.path,
      evidence: evidence
        .map(({ keyword, volume, impressions, clicks, position, previousPosition, cpc }) => ({ keyword, volume, impressions, clicks, position, previousPosition, cpc }))
        .sort((left, right) => Math.max(right.volume ?? 0, right.impressions) - Math.max(left.volume ?? 0, left.impressions))
        .slice(0, 12),
      action: page.editable && page.keyword ? { type: "improve", pageIds: [page.id] } : { type: "manual", hint: "Diese Seite liegt im Code und kann nicht automatisch umgebaut werden – Inhalte im Projekt anpassen." },
    });
  });

  // Neue Themen: eigene Leistungsbegriffe mit Nachfrage, aber ohne eigene Seiten → Landingpages für alle Orte
  (input.research?.terms ?? [])
    .filter((term) => skipTerms.has(term.term) && term.volume >= 30)
    .forEach((term) => {
      const rows = input.research!.rows.filter((row) => row.term === term.term);
      const gains = rows.map((row) => clickGain(row.volume ?? 0, row.position));
      const definition = RESEARCH_TERMS.find((entry) => entry.term === term.term);
      opportunities.push({
        id: `topic:${term.term}`,
        kind: "newTopic",
        title: `Neues Thema: ${term.label}`,
        summary: `${term.volume} Suchen pro Monat in ${rows.filter((row) => row.volume).length} Orten${term.topCities[0] ? ` (meiste in ${term.topCities.slice(0, 3).map((city) => city.city).join(", ")})` : ""} – bisher keine eigene Seite dafür.`,
        reasons: [{ kind: "newTopic", text: `Landingpages „${term.label} <Ort>“ für alle Orte anlegen (werden erst nach Freigabe veröffentlicht).` }],
        potentialClicks: round(gains.reduce((sum, value) => sum + value, 0), 1),
        valueEur: round(rows.reduce((sum, row, index) => sum + gains[index] * (row.cpc ?? term.cpc ?? 0), 0)),
        demand: term.volume,
        pageId: null,
        path: null,
        evidence: rows.slice(0, 12).map((row) => ({ keyword: row.keyword, volume: row.volume, impressions: row.impressions, clicks: row.clicks, position: row.position, previousPosition: null, cpc: row.cpc })),
        action: { type: "landing", keyword: definition?.label.split(" /")[0] ?? term.label, serviceKey: term.serviceKey },
      });
    });

  if (gapRows.length) {
    const gains = gapRows.map((row) => clickGain(row.impressions, row.position));
    opportunities.push({
      id: "gap",
      kind: "gap",
      title: `${gapRows.length} Anfragen ohne passende Seite`,
      summary: `Suchanfragen mit Kaufabsicht im Einsatzgebiet, für die keine Seite zuständig ist (z. B. ${gapRows.slice(0, 2).map((row) => `„${row.query}“`).join(", ")}).`,
      reasons: [{ kind: "gap", text: "Im Keyword-Tab unter „Ohne Zielseite“ prüfen: Ziel-Keyword einer Seite anpassen oder eine neue Seite anlegen." }],
      potentialClicks: round(gains.reduce((sum, value) => sum + value, 0), 1),
      valueEur: 0,
      demand: gapRows.reduce((sum, row) => sum + row.impressions, 0),
      pageId: null,
      path: null,
      evidence: gapRows.slice(0, 12).map((row) => ({ keyword: row.query, volume: null, impressions: row.impressions, clicks: row.clicks, position: row.position, previousPosition: row.previousPosition, cpc: null })),
      action: { type: "view", tab: "keywords", filter: "noPage" },
    });
  }

  opportunities.sort((left, right) => right.potentialClicks - left.potentialClicks || right.valueEur - left.valueEur);
  const counts: SeoOpportunitySummary["counts"] = {};
  opportunities.forEach((opportunity) => (counts[opportunity.kind] = (counts[opportunity.kind] ?? 0) + 1));
  return {
    opportunities,
    potentialClicks: round(opportunities.reduce((sum, opportunity) => sum + opportunity.potentialClicks, 0)),
    valueEur: round(opportunities.reduce((sum, opportunity) => sum + opportunity.valueEur, 0)),
    counts,
  };
}
