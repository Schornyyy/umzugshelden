"use client";

import { isMoneyPage } from "@/lib/seoIntent";
import type { SeoKeywordFilter } from "@/lib/seoKeywordReport";
import type { SeoCenterPage, SeoKeywordReport, SeoSiteSummary } from "@/types/seo/SeoCenter";
import type { OverviewRow } from "@/types/seo/SeoHistory";
import type { SeoKeywordResearch } from "@/types/seo/SeoKeywordResearch";
import { AlertTriangle, ArrowRight, Info, LoaderCircle } from "lucide-react";
import { useMemo } from "react";
import ChangeList, { movers } from "./history/ChangeList";
import { day, num, place } from "./history/historyUi";
import type { SeoHistoryState } from "./history/useSeoHistory";
import { keywordCounts } from "./SeoKeywordsPanel";
import type { OpportunityHandlers } from "./SeoOpportunity";
import type { RankingsView, SeoNavigate, SeoTab } from "./SeoTabs";
import SeoTodoList, { type SeoTodo } from "./SeoTodoList";
import { formatClicks, Tile, Trend } from "./SeoUi";

type Hint = { tone: "medium" | "info"; title: string; detail: string; action: string; tab: SeoTab; filter?: SeoKeywordFilter; view?: RankingsView };

const DAY = 24 * 60 * 60 * 1_000;

/** Hinweise zur Einrichtung und Pflege – keine Seitenaufgaben (die stehen in „Heute wichtig“). */
function hintsFor(input: { pages: SeoCenterPage[]; summary: SeoSiteSummary | null; keywords: SeoKeywordReport | null; research: SeoKeywordResearch | null; history: SeoHistoryState }): Hint[] {
  const { pages, summary, keywords, research, history } = input;
  const hints: Hint[] = [];
  const moneyPages = pages.filter((page) => page.inSitemap && isMoneyPage(page));
  const counts = keywords ? keywordCounts(keywords.rows, "money") : null;
  const maps = summary?.mapsVisibility;
  const usage = history.view?.usage;
  if (usage && usage.budget > 0 && usage.spent >= usage.budget * 0.9) {
    hints.push({ tone: "medium", title: `DataForSEO-Budget fast aufgebraucht (${usage.spent.toFixed(2)} $ von ${usage.budget.toFixed(2)} $)`, detail: "Ist die Grenze erreicht, gibt es keine neuen Top-5-Vergleiche und keine Keyword-Recherche mehr.", action: "Budget anpassen", tab: "autopilot" });
  }
  if (maps && maps.checked && maps.visible / maps.checked < 0.5) {
    hints.push({ tone: "medium", title: `In Google Maps nur bei ${maps.visible} von ${maps.checked} Suchen sichtbar`, detail: "Wer über die Karte sucht, will fast immer beauftragen. Bewertungen, Fotos und Kategorien im Google-Profil helfen am meisten.", action: "Maps-Auswertung", tab: "competitors" });
  }
  if (counts?.cannibal) hints.push({ tone: "medium", title: `${counts.cannibal} Suchbegriffe verteilen sich auf mehrere eigene Seiten`, detail: "Zwei eigene Seiten teilen sich eine Suche – das schwächt beide.", action: "Suchbegriffe ansehen", tab: "rankings", view: "queries", filter: "cannibal" });
  if (!research) hints.push({ tone: "medium", title: "Keyword-Recherche fehlt", detail: "Ohne Suchvolumen sieht das SEO-Center nur Suchen, bei denen wir schon gezeigt werden.", action: "Recherche starten", tab: "rankings", view: "research" });
  const neverAudited = moneyPages.filter((page) => !page.lastAuditAt && page.editable).length;
  if (neverAudited) hints.push({ tone: "info", title: `${neverAudited} Money Pages noch nie mit den Top 5 verglichen`, detail: "Ohne diesen Vergleich fehlen Diagnose und Verbesserungsvorschläge.", action: "Zu den Seiten", tab: "pages" });
  if (!summary || Date.now() - summary.generatedAt > 14 * DAY) hints.push({ tone: "info", title: "Konkurrenz-Auswertung ist veraltet", detail: summary ? `Stand ${new Date(summary.generatedAt).toLocaleDateString("de-DE")}.` : "Noch nicht erstellt.", action: "Aktualisieren", tab: "competitors" });
  if (history.view?.archive?.pendingMonths) hints.push({ tone: "info", title: `Search-Console-Verlauf wird noch nachgeladen (${history.view.archive.pendingMonths} Monate)`, detail: "Ältere Vergleiche werden genauer, sobald alles geladen ist. Das passiert automatisch.", action: "Details", tab: "autopilot" });
  return hints;
}

/** Summen der Money Pages (Search-Console-Archiv, 28 Tage) und des Vorzeitraums. */
function moneyTotals(rows: OverviewRow[]) {
  const money = rows.filter((row) => row.money);
  if (!money.length) return null;
  const sum = (pick: (row: OverviewRow) => number) => money.reduce((total, row) => total + pick(row), 0);
  const weighted = (side: "current" | "previous") => {
    const impressions = sum((row) => (row[side].position === null ? 0 : row[side].impressions));
    return impressions ? money.reduce((total, row) => total + (row[side].position ?? 0) * row[side].impressions, 0) / impressions : null;
  };
  return {
    clicks: sum((row) => row.current.clicks),
    previousClicks: sum((row) => row.previous.clicks),
    impressions: sum((row) => row.current.impressions),
    previousImpressions: sum((row) => row.previous.impressions),
    position: weighted("current"),
    previousPosition: weighted("previous"),
  };
}

/** Die Lage in einem Satz – ohne Fachbegriffe. */
function headline(totals: ReturnType<typeof moneyTotals>, up: number, down: number, todos: SeoTodo[]) {
  const parts: string[] = [];
  if (totals) {
    const change = totals.previousClicks ? Math.round(((totals.clicks - totals.previousClicks) / totals.previousClicks) * 100) : null;
    parts.push(`In den letzten 28 Tagen kamen ${num(totals.clicks)} Klicks über die Money Pages${change === null ? "" : ` (${change >= 0 ? "+" : ""}${change} % zu den 28 Tagen davor)`}.`);
  }
  if (up || down) parts.push(`${up} ${up === 1 ? "Seite ist" : "Seiten sind"} besser geworden, ${down} schlechter.`);
  if (!todos.length) parts.push("Gerade ist nichts zu tun.");
  else if (todos.length <= 5) parts.push(`${todos.length} ${todos.length === 1 ? "Aufgabe ist" : "Aufgaben sind"} offen – die wichtigste steht oben.`);
  else {
    // Häufigste Aufgabe nennen, damit eine große Zahl verständlich wird
    const kinds = new Map<string, number>();
    todos.forEach((todo) => {
      const title = todo.type === "task" ? todo.row.task.title : "Neue Themen und Anfragen ohne Seite";
      kinds.set(title, (kinds.get(title) ?? 0) + 1);
    });
    const [title, count] = [...kinds.entries()].sort((left, right) => right[1] - left[1])[0];
    parts.push(`Unten stehen die fünf wichtigsten Aufgaben. Insgesamt sind ${todos.length} offen, am häufigsten „${title}“ (${count}×).`);
  }
  return parts.join(" ");
}

export default function SeoToday({
  history,
  todos,
  pages,
  summary,
  keywords,
  research,
  handlers,
  onNavigate,
}: {
  history: SeoHistoryState;
  todos: SeoTodo[];
  pages: SeoCenterPage[];
  summary: SeoSiteSummary | null;
  keywords: SeoKeywordReport | null;
  research: SeoKeywordResearch | null;
  handlers: OpportunityHandlers;
  onNavigate: SeoNavigate;
}) {
  const overview = history.view?.overview ?? null;
  const moneyRows = useMemo(() => (overview?.rows ?? []).filter((row) => row.money), [overview]);
  const totals = useMemo(() => moneyTotals(moneyRows), [moneyRows]);
  const up = useMemo(() => movers(moneyRows, "up", "month"), [moneyRows]);
  const down = useMemo(() => movers(moneyRows, "down", "month"), [moneyRows]);
  const hints = useMemo(() => hintsFor({ pages, summary, keywords, research, history }), [pages, summary, keywords, research, history]);
  const possible = todos.reduce((sum, todo) => sum + todo.impact, 0);

  if (history.loading) return <p className='flex items-center gap-2 text-slate-600'><LoaderCircle className='animate-spin' size={18} /> Lage wird geladen …</p>;

  return (
    <div className='space-y-6'>
      <section className='rounded-xl border border-slate-200 bg-white p-5 shadow-sm'>
        <div className='flex flex-wrap items-baseline justify-between gap-2'>
          <h2 className='text-lg font-semibold text-slate-950'>Lage auf einen Blick</h2>
          {overview && <p className='text-xs text-slate-500'>Money Pages · Search Console bis {day(overview.end)} · verglichen mit den 28 Tagen davor</p>}
        </div>
        {history.error && <p role='alert' className='mt-2 text-sm text-red-700'>{history.error}</p>}
        <p className='mt-2 max-w-4xl text-sm leading-6 text-slate-700'>
          {overview ? headline(totals, up.length, down.length, todos) : "Der Verlauf wird gerade zum ersten Mal berechnet – die Zahlen erscheinen nach dem nächsten Tageslauf."}
        </p>
        <div className='mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4'>
          <Tile label='Klicks (28 Tage)' value={totals ? num(totals.clicks) : "–"} hint={totals ? <Trend current={totals.clicks} previous={totals.previousClicks} /> : undefined} />
          <Tile label='Wie oft gezeigt' value={totals ? num(totals.impressions) : "–"} hint={totals ? <Trend current={totals.impressions} previous={totals.previousImpressions} /> : undefined} />
          <Tile
            label='Platz bei Google (Durchschnitt)'
            value={totals ? place(totals.position) : "–"}
            hint={totals ? <Trend current={totals.position} previous={totals.previousPosition} lowerIsBetter unit='places' /> : undefined}
          />
          <Tile label='Möglich mit allen Aufgaben' value={`+${formatClicks(possible)}`} hint='zusätzliche Klicks pro Monat (Schätzung)' tone='bg-emerald-50 text-emerald-900' />
        </div>
      </section>

      <section className='space-y-3'>
        <div>
          <h2 className='text-lg font-semibold text-slate-950'>Heute wichtig</h2>
          <p className='text-sm text-slate-600'>Nach Wirkung sortiert – oben steht, was am meisten Anfragen bringen kann. „Erledigt“ blendet eine Aufgabe für 28 Tage aus, „Später“ für 7 Tage.</p>
        </div>
        <SeoTodoList todos={todos} handlers={handlers} onReload={() => void history.reload()} />
      </section>

      {overview && (
        <section className='space-y-3'>
          <div className='flex flex-wrap items-end justify-between gap-2'>
            <div>
              <h2 className='text-lg font-semibold text-slate-950'>Was hat sich verändert?</h2>
              <p className='text-sm text-slate-600'>Money Pages, letzte 28 Tage gegenüber den 28 Tagen davor – mit Ursache, soweit belegbar.</p>
            </div>
            <button type='button' onClick={() => onNavigate("weekly")} className='inline-flex items-center gap-1 text-sm font-semibold text-blue-700 hover:underline'>
              Alle Veränderungen und Ereignisse <ArrowRight className='h-4 w-4' />
            </button>
          </div>
          <div className='grid gap-4 lg:grid-cols-2'>
            <div className='rounded-xl border border-slate-200 bg-white p-5'>
              <h3 className='font-semibold text-emerald-800'>Besser geworden ({up.length})</h3>
              <ChangeList rows={up} span='month' userId={handlers.userId} limit={4} />
            </div>
            <div className='rounded-xl border border-slate-200 bg-white p-5'>
              <h3 className='font-semibold text-red-800'>Schlechter geworden ({down.length})</h3>
              <ChangeList rows={down} span='month' userId={handlers.userId} limit={4} />
            </div>
          </div>
        </section>
      )}

      {hints.length > 0 && (
        <section className='rounded-xl border border-slate-200 bg-white p-5'>
          <h2 className='font-semibold text-slate-950'>Einrichtung und Pflege</h2>
          <ul className='mt-3 grid gap-4 md:grid-cols-2'>
            {hints.map((hint) => (
              <li key={hint.title} className='flex gap-3'>
                {hint.tone === "medium" ? <AlertTriangle className='mt-0.5 h-5 w-5 shrink-0 text-amber-600' /> : <Info className='mt-0.5 h-5 w-5 shrink-0 text-blue-600' />}
                <div className='min-w-0'>
                  <p className='font-medium text-slate-950'>{hint.title}</p>
                  <p className='text-sm text-slate-600'>{hint.detail}</p>
                  <button type='button' onClick={() => onNavigate(hint.tab, { filter: hint.filter, view: hint.view })} className='mt-1 inline-flex items-center gap-1 text-sm font-semibold text-blue-700 hover:underline'>
                    {hint.action} <ArrowRight className='h-4 w-4' />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
