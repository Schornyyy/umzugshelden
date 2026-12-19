"use client";

import { isMoneyPage } from "@/lib/seoIntent";
import type { SeoKeywordFilter } from "@/lib/seoKeywordReport";
import type { SeoCenterPage, SeoKeywordReport, SeoPerformance, SeoSiteSummary } from "@/types/seo/SeoCenter";
import type { SeoKeywordResearch } from "@/types/seo/SeoKeywordResearch";
import type { SeoOpportunitySummary } from "@/types/seo/SeoOpportunity";
import { AlertTriangle, ArrowRight, CheckCircle2, Info, LoaderCircle, Telescope, TrendingUp } from "lucide-react";
import { useMemo } from "react";
import { keywordCounts } from "./SeoKeywordsPanel";
import SeoOpportunityCard, { type OpportunityHandlers } from "./SeoOpportunityCard";
import SeoPerformancePanel from "./SeoPerformancePanel";
import type { SeoTab } from "./SeoTabs";
import { formatClicks, formatDecimal, formatEuro, formatNumber, Tile } from "./SeoUi";

export type SeoNavigate = (tab: SeoTab, options?: { filter?: SeoKeywordFilter; view?: "research" }) => void;

type Hint = { tone: "medium" | "info"; title: string; detail: string; action: string; tab: SeoTab; filter?: SeoKeywordFilter; view?: "research" };

const DAY = 24 * 60 * 60 * 1_000;

/** Weitere Hinweise, die nicht als Chance mit Klick-Schätzung erscheinen. */
function hintsFor(pages: SeoCenterPage[], summary: SeoSiteSummary | null, keywords: SeoKeywordReport | null, research: SeoKeywordResearch | null): Hint[] {
  const moneyPages = pages.filter((page) => page.inSitemap && isMoneyPage(page));
  const hints: Hint[] = [];
  const counts = keywords ? keywordCounts(keywords.rows, "money") : null;
  const neverAudited = moneyPages.filter((page) => !page.lastAuditAt && page.editable).length;
  const staleAudits = moneyPages.filter((page) => page.lastAuditAt && Date.now() - page.lastAuditAt > 30 * DAY).length;
  const maps = summary?.mapsVisibility;
  if (maps && maps.checked && maps.visible / maps.checked < 0.5) {
    hints.push({ tone: "medium", title: `In Google Maps nur bei ${maps.visible} von ${maps.checked} Abfragen sichtbar`, detail: "Maps-Treffer sind fast immer Kaufabsicht. Bewertungen, Fotos und Kategorien im Unternehmensprofil sind der größte Hebel.", action: "Maps-Diagnose", tab: "maps" });
  }
  if (counts?.cannibal) hints.push({ tone: "medium", title: `${counts.cannibal} Money-Keywords verteilen sich auf mehrere Seiten`, detail: "Mehrere eigene Seiten teilen sich eine Anfrage – das schwächt beide.", action: "Anfragen prüfen", tab: "keywords", filter: "cannibal" });
  if (!research) hints.push({ tone: "medium", title: "Keyword-Recherche fehlt", detail: "Ohne Suchvolumen sieht das SEO-Center nur Anfragen, für die wir schon gefunden werden.", action: "Recherche starten", tab: "keywords", view: "research" });
  if (neverAudited) hints.push({ tone: "info", title: `${neverAudited} Money Pages noch nie analysiert`, detail: "Ohne Analyse fehlen Score, Konkurrenzvergleich und Vorschläge.", action: "Zu den Money Pages", tab: "pages" });
  if (staleAudits) hints.push({ tone: "info", title: `${staleAudits} Analysen von Money Pages älter als 30 Tage`, detail: "Rankings und Konkurrenz haben sich womöglich verändert.", action: "Zu den Money Pages", tab: "pages" });
  if (!summary || Date.now() - summary.generatedAt > 7 * DAY) hints.push({ tone: "info", title: "Konkurrenz-Auswertung ist veraltet", detail: summary ? `Stand ${new Date(summary.generatedAt).toLocaleDateString("de-DE")}.` : "Noch nicht erstellt.", action: "Aktualisieren", tab: "analysis" });
  return hints;
}

/** Summen der Anfragen mit Kaufabsicht (aktueller Zeitraum und Vorzeitraum). */
function moneyTotals(keywords: SeoKeywordReport | null) {
  if (!keywords) return null;
  const rows = keywords.rows.filter((row) => row.intent === "money");
  const sum = (pick: (row: (typeof rows)[number]) => number) => rows.reduce((total, row) => total + pick(row), 0);
  const weighted = (positionOf: (row: (typeof rows)[number]) => number | null, impressionsOf: (row: (typeof rows)[number]) => number) => {
    const impressions = sum(impressionsOf);
    return impressions ? rows.reduce((total, row) => total + (positionOf(row) ?? 0) * impressionsOf(row), 0) / impressions : null;
  };
  return {
    impressions: sum((row) => row.impressions),
    previousImpressions: sum((row) => row.previousImpressions),
    clicks: sum((row) => row.clicks),
    previousClicks: sum((row) => row.previousClicks),
    position: weighted((row) => row.position, (row) => row.impressions),
    previousPosition: weighted((row) => row.previousPosition, (row) => row.previousImpressions),
  };
}

const change = (current: number, previous: number) => (previous ? Math.round(((current - previous) / previous) * 100) : null);
const trendText = (current: number, previous: number) => {
  const value = change(current, previous);
  return value === null ? "Vorzeitraum ohne Daten" : `${value >= 0 ? "+" : ""}${value} % zu den 28 Tagen davor`;
};

/** Die Lage in einem Satz – ohne Fachbegriffe. */
function headline(money: ReturnType<typeof moneyTotals>, opportunities: SeoOpportunitySummary) {
  const parts: string[] = [];
  if (money) {
    const clicks = change(money.clicks, money.previousClicks);
    parts.push(
      `In den letzten 28 Tagen kamen ${formatNumber(money.clicks)} Klicks von Menschen, die einen Anbieter suchen${clicks === null ? "" : ` (${clicks >= 0 ? "+" : ""}${clicks} % zum Vorzeitraum)`}.`,
    );
  }
  if (opportunities.opportunities.length) {
    parts.push(`${formatNumber(opportunities.opportunities.length)} Chancen könnten zusammen etwa ${formatClicks(opportunities.potentialClicks)} Klicks pro Monat mehr bringen.`);
  }
  return parts.join(" ");
}

export default function SeoOverview({
  pages,
  summary,
  keywords,
  keywordsLoading,
  research,
  opportunities,
  handlers,
  performance,
  performanceLoading,
  onRefreshPerformance,
  onNavigate,
}: {
  pages: SeoCenterPage[];
  summary: SeoSiteSummary | null;
  keywords: SeoKeywordReport | null;
  keywordsLoading: boolean;
  research: SeoKeywordResearch | null;
  opportunities: SeoOpportunitySummary;
  handlers: OpportunityHandlers;
  performance: SeoPerformance | null;
  performanceLoading: boolean;
  onRefreshPerformance: () => void;
  onNavigate: SeoNavigate;
}) {
  const hints = useMemo(() => hintsFor(pages, summary, keywords, research), [pages, summary, keywords, research]);
  const moneyPages = pages.filter((page) => page.inSitemap && isMoneyPage(page));
  const scored = moneyPages.filter((page) => page.score !== null);
  const money = useMemo(() => moneyTotals(keywords), [keywords]);
  const coverage = useMemo(() => {
    if (!research) return null;
    const volume = research.terms.reduce((sum, term) => sum + term.volume, 0);
    return volume ? { volume, visible: research.terms.reduce((sum, term) => sum + term.volume * term.visibleShare, 0) / volume } : null;
  }, [research]);
  // Neue Keywords: Nachfrage, bei der wir noch nicht auf Seite 1 stehen
  const newKeywords = useMemo(
    () => (research?.rows ?? []).filter((row) => row.volume && row.status !== "top" && row.status !== "visible").sort((left, right) => (right.volume ?? 0) - (left.volume ?? 0)).slice(0, 8),
    [research],
  );
  const top = opportunities.opportunities.slice(0, 5);

  return (
    <div className='space-y-6'>
      <section className='rounded-xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-white p-5'>
        <h2 className='flex items-center gap-2 text-lg font-semibold text-emerald-950'><TrendingUp className='h-5 w-5' /> Lage auf einen Blick</h2>
        <p className='mt-2 max-w-4xl text-sm leading-6 text-emerald-950'>{keywordsLoading && !keywords ? "Daten werden geladen …" : headline(money, opportunities)}</p>
        <div className='mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6'>
          <Tile label='Klicks mit Kaufabsicht' value={money ? formatNumber(money.clicks) : "–"} hint={money ? trendText(money.clicks, money.previousClicks) : "Search Console, 28 Tage"} tone='bg-white text-slate-900' />
          <Tile label='Impressionen mit Kaufabsicht' value={money ? formatNumber(money.impressions) : "–"} hint={money ? trendText(money.impressions, money.previousImpressions) : undefined} tone='bg-white text-slate-900' />
          <Tile label='Ø Position (Kaufabsicht)' value={money?.position ? formatDecimal(money.position) : "–"} hint={money?.previousPosition ? `vorher ${formatDecimal(money.previousPosition)} (kleiner ist besser)` : undefined} tone='bg-white text-slate-900' />
          <Tile
            label='Nachfrage auf Seite 1'
            value={coverage ? `${Math.round(coverage.visible * 100)} %` : "–"}
            hint={coverage ? `von ${formatNumber(coverage.volume)} Suchen/Monat im Einsatzgebiet` : "nach der Keyword-Recherche"}
            tone='bg-white text-emerald-800'
          />
          <Tile label='Mögliche Mehr-Klicks' value={`+${formatClicks(opportunities.potentialClicks)}`} hint={opportunities.valueEur ? `pro Monat · Werbewert ${formatEuro(opportunities.valueEur)}` : "pro Monat"} tone='bg-white text-violet-800' />
          <Tile
            label='Ø SEO-Score Money Pages'
            value={scored.length ? Math.round(scored.reduce((total, page) => total + (page.score ?? 0), 0) / scored.length) : "–"}
            hint={`${moneyPages.filter((page) => page.lastAuditAt).length} von ${moneyPages.length} analysiert`}
            tone='bg-white text-blue-900'
          />
        </div>
      </section>

      <section className='space-y-3'>
        <div className='flex flex-wrap items-end justify-between gap-2'>
          <div>
            <h2 className='text-lg font-semibold text-slate-950'>Die größten Chancen</h2>
            <p className='text-sm text-slate-600'>Nach erwarteten Mehr-Klicks sortiert. Ein Klick auf „Seite verbessern“ startet Analyse, Umbau und Erfolgskontrolle.</p>
          </div>
          <button type='button' onClick={() => onNavigate("chances")} className='inline-flex items-center gap-1 text-sm font-semibold text-blue-700 hover:underline'>
            Alle {formatNumber(opportunities.opportunities.length)} Chancen <ArrowRight className='h-4 w-4' />
          </button>
        </div>
        {top.length ? (
          <ul className='space-y-3'>
            {top.map((opportunity, index) => <SeoOpportunityCard key={opportunity.id} opportunity={opportunity} handlers={handlers} rank={index + 1} compact />)}
          </ul>
        ) : keywordsLoading ? (
          <p className='flex items-center gap-2 text-sm text-slate-500'><LoaderCircle className='h-4 w-4 animate-spin' /> Chancen werden berechnet …</p>
        ) : (
          <p className='flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-5 text-sm text-emerald-800'><CheckCircle2 className='h-5 w-5' /> Aktuell keine offenen Chancen.</p>
        )}
      </section>

      <div className='grid gap-4 lg:grid-cols-2'>
        <section className='rounded-xl border border-slate-200 bg-white p-5'>
          <div className='flex items-start justify-between gap-3'>
            <div>
              <h2 className='flex items-center gap-2 font-semibold text-slate-950'><Telescope className='h-5 w-5 text-violet-700' /> Gesucht, aber noch nicht auf Seite 1</h2>
              <p className='mt-1 text-sm text-slate-600'>Keywords mit echtem Suchvolumen aus der Keyword-Recherche.</p>
            </div>
            <button type='button' onClick={() => onNavigate("keywords", { view: "research" })} className='shrink-0 text-sm font-semibold text-blue-700 hover:underline'>
              Recherche
            </button>
          </div>
          {newKeywords.length ? (
            <table className='mt-3 w-full text-sm'>
              <thead className='text-xs uppercase text-slate-500'>
                <tr><th className='py-1 text-left font-semibold'>Keyword</th><th className='py-1 text-right font-semibold'>Suchen/Monat</th><th className='py-1 text-right font-semibold'>Position</th></tr>
              </thead>
              <tbody className='divide-y divide-slate-100'>
                {newKeywords.map((row) => (
                  <tr key={row.keyword}>
                    <td className='py-1.5'>
                      {row.keyword}
                      {!row.pageId && <span className='ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600'>ohne Seite</span>}
                    </td>
                    <td className='py-1.5 text-right font-semibold'>{formatNumber(row.volume ?? 0)}</td>
                    <td className='py-1.5 text-right text-slate-600'>{row.position === null ? "nicht sichtbar" : formatDecimal(row.position)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className='mt-3 text-sm text-slate-500'>{research ? "Für alle recherchierten Keywords stehen wir auf Seite 1." : "Noch keine Recherche – im Tab „Keywords“ → „Keyword-Recherche“ starten."}</p>
          )}
        </section>

        <section className='rounded-xl border border-slate-200 bg-white p-5'>
          <h2 className='font-semibold text-slate-950'>Weitere Hinweise</h2>
          {hints.length ? (
            <ul className='mt-3 space-y-3'>
              {hints.map((hint) => (
                <li key={hint.title} className='flex gap-3'>
                  {hint.tone === "medium" ? <AlertTriangle className='mt-0.5 h-5 w-5 shrink-0 text-amber-600' /> : <Info className='mt-0.5 h-5 w-5 shrink-0 text-blue-600' />}
                  <div className='min-w-0'>
                    <p className='font-medium text-slate-950'>{hint.title}</p>
                    <p className='text-sm text-slate-600'>{hint.detail}</p>
                    <button
                      type='button'
                      onClick={() => onNavigate(hint.tab, { filter: hint.filter, view: hint.view })}
                      className='mt-1 inline-flex items-center gap-1 text-sm font-semibold text-blue-700 hover:underline'>
                      {hint.action} <ArrowRight className='h-4 w-4' />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className='mt-3 flex items-center gap-2 text-sm text-emerald-800'><CheckCircle2 className='h-5 w-5' /> Nichts weiter zu tun.</p>
          )}
        </section>
      </div>

      <SeoPerformancePanel performance={performance} loading={performanceLoading} onRefresh={onRefreshPerformance} />
    </div>
  );
}
