"use client";

import { getSeoPageHistoryAction } from "@/actions/seoHistoryActions";
import TrendLineChart, { type TrendMarker } from "@/components/charts/TrendLineChart";
import { verdictBasis } from "@/lib/seoChange";
import { mondayOf } from "@/lib/seoGscData";
import { unreadByGoogle } from "@/lib/seoPageDiagnosis";
import type { SeoCenterPage } from "@/types/seo/SeoCenter";
import type { PageHistoryView, SeoEvent } from "@/types/seo/SeoHistory";
import { LoaderCircle } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Card, Tile, Trend } from "../SeoUi";
import EventList from "./EventList";
import { authInput, day, num, place } from "./historyUi";
import PageKeywordsCard from "./PageKeywordsCard";
import TaskAction from "./TaskAction";
import VerdictBadge from "./VerdictBadge";
import VersionList from "./VersionList";

const PERIODS = [
  { key: "28", label: "28 Tage", days: 28 },
  { key: "90", label: "3 Monate", days: 91 },
  { key: "365", label: "12 Monate", days: 365 },
  { key: "change", label: "seit letzter Änderung", days: 0 },
] as const;

/** Markierungen im Diagramm: Buchstabe und Erklärung. */
const MARKERS: Record<string, { label: string; text: string }> = {
  aenderung: { label: "Ä", text: "eigene Änderung" },
  vorlage: { label: "Ä", text: "eigene Änderung" },
  "index-gelesen": { label: "G", text: "Google hat die Seite gelesen" },
  serp: { label: "W", text: "Wettbewerber in den Top 5" },
  "google-update": { label: "U", text: "Google-Update" },
};
const LEGEND = [...new Map(Object.values(MARKERS).map((marker) => [marker.label, marker])).values()];

type Day = PageHistoryView["days"][number];

/**
 * Markierungen im gewählten Zeitraum: eine je Tag (bei Wochenwerten je Woche); mehrere Arten am
 * selben Punkt werden zusammengefasst („ÄG“), damit sich die Buchstaben nicht überdecken.
 */
function markersOf(events: SeoEvent[], from: string, weekly: boolean): TrendMarker[] {
  const markers = new Map<string, { labels: Set<string>; titles: string[] }>();
  for (const event of events) {
    const eventDay = new Date(event.at).toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
    const marker = MARKERS[event.type];
    if (!marker || eventDay < from) continue;
    const date = weekly ? mondayOf(eventDay) : eventDay;
    const entry = markers.get(date) ?? { labels: new Set<string>(), titles: [] };
    entry.labels.add(marker.label);
    if (entry.titles.length < 6) entry.titles.push(`${day(event.at)}: ${event.title}`);
    markers.set(date, entry);
  }
  return [...markers.entries()].map(([date, entry]) => ({ date, label: [...entry.labels].join(""), title: entry.titles.join("\n") }));
}

/** Wochenwerte (ab Montag): Klicks und Anzeigen summiert, Platz nach Anzeigen gewichtet – ruhiger als Tageswerte. */
function byWeek(days: Day[]): Day[] {
  const weeks = new Map<string, Day & { weight: number }>();
  for (const entry of days) {
    const monday = mondayOf(entry.date);
    const week = weeks.get(monday) ?? { date: monday, clicks: 0, impressions: 0, position: 0, provisional: false, weight: 0 };
    week.clicks += entry.clicks;
    week.impressions += entry.impressions;
    if (entry.position !== null && entry.impressions) {
      week.position = (week.position ?? 0) + entry.position * entry.impressions;
      week.weight += entry.impressions;
    }
    week.provisional ||= entry.provisional;
    weeks.set(monday, week);
  }
  return [...weeks.values()].map(({ weight, ...week }) => ({ ...week, position: weight ? (week.position ?? 0) / weight : null }));
}

function IndexTile({ page }: { page?: SeoCenterPage | null }) {
  const index = page?.index;
  if (!index) return <Tile label='Bei Google' value='–' hint='noch nicht geprüft' />;
  if (!index.indexed) return <Tile label='Bei Google' value='fehlt' hint={index.coverage} tone='bg-red-50 text-red-900' />;
  const unread = unreadByGoogle(index);
  return (
    <Tile
      label='Bei Google'
      value={unread ? "alte Fassung" : "aktuell"}
      hint={unread ?? (index.lastCrawlAt ? `zuletzt gelesen am ${day(index.lastCrawlAt)}` : undefined)}
      tone={unread ? "bg-amber-50 text-amber-900" : "bg-emerald-50 text-emerald-900"}
    />
  );
}

/**
 * Verlauf einer Seite: was tun, Kennzahlen, Diagramme mit Ereignissen, Änderungen (zurücksetzbar),
 * Suchbegriffe und Keyword-Recherche.
 */
export default function SeoPageHistory({ pageId, userId, page, onChanged }: { pageId: string; userId: string; page?: SeoCenterPage | null; onChanged: () => void }) {
  const [view, setView] = useState<PageHistoryView | null>(null);
  const [error, setError] = useState("");
  const [period, setPeriod] = useState<(typeof PERIODS)[number]["key"]>("90");

  const load = useCallback(async () => {
    const result = await getSeoPageHistoryAction({ ...(await authInput()), pageId });
    if (result.success) setView(result.data);
    else setError(result.error);
  }, [pageId]);

  useEffect(() => {
    void load().catch((caught) => setError(String(caught)));
  }, [load]);

  const restored = () => {
    void load();
    onChanged();
  };

  if (error) return <p role='alert' className='rounded-lg bg-red-50 p-3 text-sm text-red-700'>{error}</p>;
  if (!view) return <p className='flex items-center gap-2 text-slate-600'><LoaderCircle className='animate-spin' size={18} /> Verlauf wird geladen …</p>;

  const { analysis } = view;
  const task = analysis?.task;
  const length = PERIODS.find((entry) => entry.key === period)!.days;
  const daily = period === "change" ? view.days.filter((entry) => view.lastChange && entry.date >= view.lastChange) : view.days.slice(-length);
  // Ab drei Monaten Wochenwerte – Tageswerte schwanken bei wenigen Anzeigen stark
  const weekly = daily.length > 45;
  const points = weekly ? byWeek(daily) : daily;
  const markers = points.length ? markersOf(view.events, points[0].date, weekly) : [];
  const series = (key: "position" | "impressions" | "clicks") => points.map((entry) => ({ date: entry.date, value: entry[key] }));
  const unit = weekly ? "pro Woche" : "pro Tag";
  const charts = [
    { key: "position", title: "Platz bei Google (Durchschnitt)", hint: `Platz 1 ist oben${weekly ? ", Wochenschnitt" : ""}. Ohne Anzeige kein Platz.`, format: place, invert: true },
    { key: "clicks", title: `Klicks ${unit}`, hint: "Wie oft jemand auf unser Ergebnis geklickt hat.", format: num, invert: false },
    { key: "impressions", title: `Wie oft gezeigt ${unit}`, hint: "Wie oft die Seite in den Suchergebnissen stand.", format: num, invert: false },
  ] as const;
  const d28 = analysis?.d28;

  return (
    <div className='space-y-5'>
      <Card title='Was tun?' action={analysis && <VerdictBadge verdict={analysis.d28.verdict} basis={verdictBasis(analysis.d28)} />}>
        {!analysis && <p>Diese Seite wird beim nächsten Tageslauf ausgewertet.</p>}
        {task && (
          <div className='space-y-2'>
            <p className='text-lg font-semibold text-slate-950'>{task.title}</p>
            <p>{task.reason}</p>
            {view.taskState?.kind === task.kind && view.taskState.until > Date.now() && (
              <p className='text-xs text-slate-500'>Als „{view.taskState.status}“ markiert bis {day(view.taskState.until)}.</p>
            )}
            <TaskAction task={task} pageId={view.pageId} userId={userId} onDone={restored} />
          </div>
        )}
        {analysis && !view.money && <p>Ratgeber- und Infoseiten bekommen keine Aufgabe – der Fokus liegt auf den Seiten, die Anfragen bringen.</p>}
        {analysis && (
          <div className='mt-4 border-t border-slate-100 pt-3'>
            <p className='font-medium text-slate-900'>Warum?</p>
            {analysis.causes.note && <p className='text-xs text-slate-500'>{analysis.causes.note}</p>}
            <ul className='mt-2 space-y-2'>
              {analysis.causes.causes.map((cause, index) => (
                <li key={index}>
                  <p>
                    {cause.text} <span className='rounded bg-slate-100 px-1.5 py-0.5 text-xs'>{cause.confidence}</span>
                  </p>
                  <p className='text-xs text-slate-500'>{cause.evidence} · Quelle: {cause.source}</p>
                </li>
              ))}
            </ul>
            {analysis.sinceChange && (
              <p className='mt-2 text-xs text-slate-600'>
                Seit Google die letzte Änderung gelesen hat ({day(analysis.sinceChange.readDate)}): Platz {place(analysis.sinceChange.previous.position)} → {place(analysis.sinceChange.current.position)}, Klicks{" "}
                {num(analysis.sinceChange.previous.clicks)} → {num(analysis.sinceChange.current.clicks)}
              </p>
            )}
          </div>
        )}
      </Card>

      <div className='grid grid-cols-2 gap-3 lg:grid-cols-4'>
        <Tile label='Platz bei Google (28 Tage)' value={d28 ? place(d28.current.position) : "–"} hint={d28 ? <Trend current={d28.current.position} previous={d28.previous.position} lowerIsBetter unit='places' /> : undefined} />
        <Tile label='Klicks (28 Tage)' value={d28 ? num(d28.current.clicks) : "–"} hint={d28 ? <Trend current={d28.current.clicks} previous={d28.previous.clicks} /> : undefined} />
        <Tile label='Wie oft gezeigt (28 Tage)' value={d28 ? num(d28.current.impressions) : "–"} hint={d28 ? <Trend current={d28.current.impressions} previous={d28.previous.impressions} /> : undefined} />
        <IndexTile page={page} />
      </div>

      <Card title='Verlauf bei Google'>
        <div className='flex flex-wrap gap-1' role='group' aria-label='Zeitraum'>
          {PERIODS.map((entry) => (
            <button
              key={entry.key}
              type='button'
              aria-pressed={period === entry.key}
              disabled={entry.key === "change" && !view.lastChange}
              onClick={() => setPeriod(entry.key)}
              className={`rounded-md border px-3 py-1.5 text-sm disabled:opacity-40 ${period === entry.key ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 text-slate-700"}`}>
              {entry.label}
            </button>
          ))}
        </div>
        {!points.length ? (
          <p className='mt-3 text-slate-500'>Noch keine Daten im Zeitraum.</p>
        ) : (
          <>
            <p className='mt-2 text-xs text-slate-500'>
              {day(daily[0].date)} bis {day(daily.at(-1)!.date)} · {weekly ? "Wochenwerte" : "Tageswerte"} · die letzten Tage sind vorläufig.
            </p>
            {markers.length > 0 && (
              <p className='mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600'>
                Markierungen:
                {LEGEND.map((marker) => (
                  <span key={marker.label}>
                    <strong className='font-semibold text-slate-800'>{marker.label}</strong> = {marker.text}
                  </span>
                ))}
              </p>
            )}
            <div className='mt-3 space-y-5'>
              {charts.map((chart) => (
                <figure key={chart.key}>
                  <figcaption>
                    <span className='font-medium text-slate-900'>{chart.title}</span> <span className='text-xs text-slate-500'>{chart.hint}</span>
                  </figcaption>
                  <div className='mt-1 hidden sm:block'><TrendLineChart points={series(chart.key)} label={chart.title} format={chart.format} invert={chart.invert} markers={markers} width={960} /></div>
                  <div className='mt-1 sm:hidden'><TrendLineChart points={series(chart.key)} label={chart.title} format={chart.format} invert={chart.invert} markers={markers} width={340} /></div>
                </figure>
              ))}
            </div>
            <details className='mt-3'>
              <summary className='cursor-pointer text-sm font-medium text-blue-700'>Als Tabelle anzeigen</summary>
              <div className='mt-2 max-h-80 overflow-auto'>
                <table className='w-full text-left text-xs'>
                  <thead className='sticky top-0 bg-white'>
                    <tr><th className='py-1'>{weekly ? "Woche ab" : "Tag"}</th><th>Platz</th><th>gezeigt</th><th>Klicks</th></tr>
                  </thead>
                  <tbody>
                    {[...points].reverse().map((entry) => (
                      <tr key={entry.date} className='border-t border-slate-100'>
                        <td className='py-1'>{day(entry.date)}{entry.provisional ? " (vorläufig)" : ""}</td>
                        <td>{place(entry.position)}</td>
                        <td>{num(entry.impressions)}</td>
                        <td>{num(entry.clicks)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </>
        )}
      </Card>

      <Card title='Änderungen an dieser Seite'>
        <p className='-mt-1 mb-2 text-xs text-slate-500'>Jede Änderung legt eine Sicherung an. „Was wurde geändert?“ zeigt den Unterschied, „Diesen Stand wiederherstellen“ setzt die Seite zurück.</p>
        <VersionList versions={view.versions} onRestored={restored} />
      </Card>

      <div className='grid gap-5 xl:grid-cols-2'>
        <Card title='Wonach gesucht wurde (28 Tage)'>
          {!analysis?.queries.length ? (
            <p className='text-slate-500'>Noch keine Suchanfragen.</p>
          ) : (
            <div className='max-h-96 overflow-auto'>
              <table className='w-full min-w-[30rem] text-left text-sm'>
                <thead className='sticky top-0 bg-white text-xs text-slate-500'>
                  <tr><th className='py-1'>Suchanfrage</th><th>Platz</th><th>gezeigt</th><th>Klicks</th><th>Veränderung</th></tr>
                </thead>
                <tbody>
                  {analysis.queries.map((query) => (
                    <tr key={query.query} className='border-t border-slate-100'>
                      <td className='py-1.5 pr-2'>{query.query}</td>
                      <td>{place(query.previous.position)} → {place(query.current.position)}</td>
                      <td>{num(query.previous.impressions)} → {num(query.current.impressions)}</td>
                      <td>{num(query.previous.clicks)} → {num(query.current.clicks)}</td>
                      <td><VerdictBadge verdict={query.verdict} basis={query.basis} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title='Ereignisse'>
          <EventList events={view.events} limit={8} />
        </Card>
      </div>

      <div id='keywords' className='scroll-mt-4'>
        <PageKeywordsCard pageId={view.pageId} userId={userId} />
      </div>
    </div>
  );
}
