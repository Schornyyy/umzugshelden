"use client";

import { isMoneyPage } from "@/lib/seoIntent";
import type { SeoKeywordFilter } from "@/lib/seoKeywordReport";
import type { SeoCenterPage, SeoCenterRun, SeoKeywordReport, SeoPerformance, SeoSiteSummary } from "@/types/seo/SeoCenter";
import { AlertTriangle, ArrowRight, CheckCircle2, Info, LoaderCircle } from "lucide-react";
import { useMemo } from "react";
import { keywordCounts } from "./SeoKeywordsPanel";
import SeoPerformancePanel from "./SeoPerformancePanel";
import type { SeoTab } from "./SeoTabs";
import { formatDecimal, formatNumber, Tile } from "./SeoUi";

type Step = { money?: boolean; tone: "high" | "medium" | "info"; title: string; detail: string; action: string; tab: SeoTab; filter?: SeoKeywordFilter };

const TONE = {
  high: { box: "border-red-200 bg-red-50", icon: <AlertTriangle className='h-5 w-5 text-red-600' /> },
  medium: { box: "border-amber-200 bg-amber-50", icon: <AlertTriangle className='h-5 w-5 text-amber-600' /> },
  info: { box: "border-slate-200 bg-white", icon: <Info className='h-5 w-5 text-blue-600' /> },
};

const DAY = 24 * 60 * 60 * 1_000;

/** Was als Nächstes zu tun ist – aus Seiten, Gesamtanalyse und Search-Console-Keywords abgeleitet. */
function nextSteps(pages: SeoCenterPage[], summary: SeoSiteSummary | null, keywords: SeoKeywordReport | null, run: SeoCenterRun | null): Step[] {
  const moneyPages = pages.filter((page) => page.inSitemap && isMoneyPage(page));
  const steps: Step[] = [];
  const counts = keywords ? keywordCounts(keywords.rows, "money") : null;
  const neverAudited = moneyPages.filter((page) => !page.lastAuditAt).length;
  const staleAudits = moneyPages.filter((page) => page.lastAuditAt && Date.now() - page.lastAuditAt > 30 * DAY).length;
  const quickWins = moneyPages.filter((page) => page.rank !== null && page.rank >= 4 && page.rank <= 10).length;
  const weak = moneyPages.filter((page) => page.score !== null && page.score < 50).length;

  if (run?.status === "running") steps.push({ tone: "info", title: "Ein Lauf ist aktiv", detail: `${run.cursor}/${run.total} Seiten bearbeitet.`, action: "Fortschritt ansehen", tab: "pages" });
  if (counts?.chances) steps.push({ money: true, tone: "high", title: `${counts.chances} Money-Keywords auf Position 4–30`, detail: "Anfragen mit Kaufabsicht, bei denen wir schon gefunden werden. Jeder Platz nach oben bringt direkt Anfragen.", action: "Chancen ansehen", tab: "keywords", filter: "chances" });
  if (counts?.cannibal) steps.push({ money: true, tone: "high", title: `${counts.cannibal} Money-Keywords mit Kannibalisierung`, detail: "Mehrere eigene Seiten teilen sich eine Anfrage mit Kaufabsicht – die Stadt-/Leistungsseite sollte sie allein übernehmen.", action: "Anfragen prüfen", tab: "keywords", filter: "cannibal" });
  if (counts?.losers) steps.push({ money: true, tone: "high", title: `${counts.losers} Money-Keywords haben Positionen verloren`, detail: "Gegenüber den 28 Tagen davor schlechter platziert – Konkurrenz und Inhalt der Seite prüfen.", action: "Verlierer ansehen", tab: "keywords", filter: "losers" });
  if (quickWins) steps.push({ money: true, tone: "high", title: `${quickWins} Money Pages auf Google-Platz 4–10`, detail: "Knapp vor den Top 3 – Analyse öffnen und Vorschläge umsetzen.", action: "Zu den Seiten", tab: "pages" });
  if (counts?.noPage) steps.push({ money: true, tone: "medium", title: `${counts.noPage} Money-Keywords im Einsatzgebiet ohne passende Seite`, detail: "Hier wird nach uns gesucht, aber keine Stadt-/Leistungsseite ist darauf ausgerichtet.", action: "Lücken ansehen", tab: "keywords", filter: "noPage" });
  if (weak) steps.push({ money: true, tone: "medium", title: `${weak} Money Pages mit SEO-Score unter 50`, detail: "Inhalt oder Ausrichtung passt nicht zum Keyword.", action: "Zu den Seiten", tab: "pages" });
  if (neverAudited) steps.push({ money: true, tone: "medium", title: `${neverAudited} Money Pages noch nie analysiert`, detail: "Ohne Analyse fehlen Score, Konkurrenzvergleich und Vorschläge.", action: "Analyse starten", tab: "pages" });
  const maps = summary?.mapsVisibility;
  if (maps && maps.checked && maps.visible / maps.checked < 0.5) {
    steps.push({ money: true, tone: "medium", title: `In Google Maps nur bei ${maps.visible} von ${maps.checked} Abfragen sichtbar`, detail: "Maps-Treffer sind fast immer Kaufabsicht. Bewertungen, Fotos und Kategorien im Unternehmensprofil sind der größte Hebel.", action: "Maps-Diagnose", tab: "maps" });
  }
  if (staleAudits) steps.push({ tone: "info", title: `${staleAudits} Analysen von Money Pages älter als 30 Tage`, detail: "Rankings und Konkurrenz haben sich womöglich verändert.", action: "Zu den Seiten", tab: "pages" });
  if (!summary || Date.now() - summary.generatedAt > 7 * DAY) steps.push({ tone: "info", title: "Gesamtanalyse ist veraltet", detail: summary ? `Stand ${new Date(summary.generatedAt).toLocaleDateString("de-DE")}.` : "Noch nicht erstellt.", action: "Aktualisieren", tab: "analysis" });
  return steps;
}

/** Summen der Money-Keywords für einen Zeitraum (aktuell oder Vorzeitraum). */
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
    infoImpressions: keywords.rows.filter((row) => row.intent === "info").reduce((total, row) => total + row.impressions, 0),
  };
}

const trend = (current: number, previous: number) => (previous ? `${current >= previous ? "+" : ""}${Math.round(((current - previous) / previous) * 100)} % zum Vorzeitraum` : "Vorzeitraum ohne Daten");

export default function SeoOverview({
  pages,
  summary,
  run,
  keywords,
  keywordsLoading,
  performance,
  performanceLoading,
  onRefreshPerformance,
  onNavigate,
}: {
  pages: SeoCenterPage[];
  summary: SeoSiteSummary | null;
  run: SeoCenterRun | null;
  keywords: SeoKeywordReport | null;
  keywordsLoading: boolean;
  performance: SeoPerformance | null;
  performanceLoading: boolean;
  onRefreshPerformance: () => void;
  onNavigate: (tab: SeoTab, filter?: SeoKeywordFilter) => void;
}) {
  const steps = useMemo(() => nextSteps(pages, summary, keywords, run), [pages, summary, keywords, run]);
  const moneyPages = pages.filter((page) => page.inSitemap && isMoneyPage(page));
  const ranked = moneyPages.filter((page) => page.rank !== null);
  const scored = moneyPages.filter((page) => page.score !== null);
  const money = useMemo(() => moneyTotals(keywords), [keywords]);

  return (
    <div className='space-y-6'>
      <section className='rounded-xl border border-emerald-200 bg-emerald-50/50 p-5'>
        <div className='flex flex-wrap items-baseline justify-between gap-2'>
          <h2 className='text-lg font-semibold text-emerald-950'>Money Pages & Anfragen mit Kaufabsicht</h2>
          <p className='text-xs text-emerald-900/70'>Stadt-, Leistungs- und Startseite · Search Console, letzte 28 Tage</p>
        </div>
        <div className='mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6'>
          <Tile label='Impressionen (Kaufabsicht)' value={money ? formatNumber(money.impressions) : keywordsLoading ? "…" : "–"} hint={money ? trend(money.impressions, money.previousImpressions) : undefined} tone='bg-white text-slate-900' />
          <Tile label='Klicks (Kaufabsicht)' value={money ? formatNumber(money.clicks) : keywordsLoading ? "…" : "–"} hint={money ? trend(money.clicks, money.previousClicks) : undefined} tone='bg-white text-slate-900' />
          <Tile
            label='Ø Position (Kaufabsicht)'
            value={money?.position ? formatDecimal(money.position) : "–"}
            hint={money?.previousPosition ? `vorher ${formatDecimal(money.previousPosition)}` : undefined}
            tone='bg-white text-slate-900'
          />
          <Tile label='Ø SEO-Score Money Pages' value={scored.length ? Math.round(scored.reduce((total, page) => total + (page.score ?? 0), 0) / scored.length) : "–"} hint={`${moneyPages.filter((page) => page.lastAuditAt).length}/${moneyPages.length} analysiert`} tone='bg-white text-blue-900' />
          <Tile label='Money Pages in den Top 3' value={ranked.filter((page) => (page.rank ?? 99) <= 3).length} hint='für ihr Ziel-Keyword' tone='bg-white text-emerald-800' />
          <Tile label='Money Pages auf Platz 4–10' value={ranked.filter((page) => (page.rank ?? 0) >= 4 && (page.rank ?? 0) <= 10).length} hint='Quick Wins' tone='bg-white text-amber-800' />
        </div>
        {money && money.infoImpressions > money.impressions && (
          <p className='mt-3 text-sm text-emerald-950'>
            Zum Vergleich: Informationssuchen (z. B. Sperrmüll-Anmeldung) bringen {formatNumber(money.infoImpressions)} Impressionen – mehr Sichtbarkeit, aber kaum Aufträge.
            Der Hebel für Umsatz liegt bei den Money-Keywords.
          </p>
        )}
      </section>

      <section className='rounded-xl border border-slate-200 bg-white p-6 shadow-sm'>
        <h2 className='text-lg font-semibold text-slate-950'>Nächste Schritte</h2>
        <p className='mt-1 text-sm text-slate-600'>Nach Wirkung sortiert. Ein Klick führt direkt zur passenden Ansicht.</p>
        {keywordsLoading && !keywords && (
          <p className='mt-3 flex items-center gap-2 text-sm text-slate-500'><LoaderCircle className='h-4 w-4 animate-spin' /> Keyword-Daten werden geladen …</p>
        )}
        {steps.length ? (
          <ul className='mt-4 grid gap-3 lg:grid-cols-2'>
            {steps.map((step) => (
              <li key={step.title} className={`flex gap-3 rounded-lg border p-4 ${TONE[step.tone].box}`}>
                <span className='mt-0.5 shrink-0'>{TONE[step.tone].icon}</span>
                <div className='min-w-0 flex-1'>
                  <p className='font-semibold text-slate-950'>{step.title}</p>
                  <p className='mt-1 text-sm text-slate-700'>{step.detail}</p>
                  <button type='button' onClick={() => onNavigate(step.tab, step.filter)} className='mt-2 inline-flex items-center gap-1 text-sm font-semibold text-blue-700 hover:underline'>
                    {step.action} <ArrowRight className='h-4 w-4' />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className='mt-4 flex items-center gap-2 text-sm text-emerald-800'><CheckCircle2 className='h-5 w-5' /> Aktuell keine offenen Aufgaben.</p>
        )}
      </section>

      <SeoPerformancePanel performance={performance} loading={performanceLoading} onRefresh={onRefreshPerformance} />
    </div>
  );
}
