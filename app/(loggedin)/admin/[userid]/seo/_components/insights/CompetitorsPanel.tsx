"use client";

import { SERIES_COLORS } from "@/components/charts/chartColors";
import MultiLineChart from "@/components/charts/MultiLineChart";
import type { SeoInsights } from "@/types/seo/SeoInsights";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Fragment, useMemo, useState } from "react";
import { Card } from "../SeoUi";
import { decimal, Delta, number, type InsightSelection } from "./insightsUi";
import { shareRows, weekCategories, type OpenKeyword } from "./InsightsOverview";

/** Linien: eigene Domain plus die stärksten Konkurrenten (Farben in fester Reihenfolge). */
const CHART_COMPETITORS = 4;

/** Wer in den Top 5 eurer Ziel-Keywords steht – Sichtbarkeit je Woche, Anteil und Überschneidungen. */
export default function CompetitorsPanel({ data, selection, onOpenKeyword }: { data: SeoInsights; selection: InsightSelection; onOpenKeyword: OpenKeyword }) {
  const [portals, setPortals] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const { index, base } = selection;
  const covered = index >= data.serpFrom;
  // Eigene Domain oben, darunter nach Sichtbarkeit
  const rows = useMemo(() => {
    const all = shareRows(data, index, base, portals);
    return [...all.filter((row) => row.domain.own), ...all.filter((row) => !row.domain.own)];
  }, [base, data, index, portals]);

  const chart = useMemo(() => {
    const latest = data.weeks.length - 1;
    const own = data.competitors.find((domain) => domain.own);
    const others = data.competitors
      .filter((domain) => !domain.own && (portals || !domain.portal))
      .sort((left, right) => (right.visibility[latest] ?? 0) - (left.visibility[latest] ?? 0))
      .slice(0, CHART_COMPETITORS);
    const chosen = [...(own ? [own] : []), ...others];
    return {
      categories: weekCategories(data).slice(data.serpFrom),
      series: chosen.map((domain, position) => ({ key: domain.domain, label: domain.own ? `${domain.domain} (ihr)` : domain.domain, color: SERIES_COLORS[position], values: domain.visibility.slice(data.serpFrom) })),
    };
  }, [data, portals]);

  if (!data.competitors.length) return <p className='rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-sm text-slate-600'>Noch keine SERP-Abfragen gespeichert.</p>;

  return (
    <div className='space-y-4'>
      <Card
        title='Sichtbarkeit in euren Keywords je Woche'
        action={
          <label className='inline-flex items-center gap-2 text-sm text-slate-600'>
            <input type='checkbox' checked={portals} onChange={(event) => setPortals(event.target.checked)} className='h-4 w-4 rounded border-slate-300' />
            Portale und Verzeichnisse zeigen
          </label>
        }>
        <p className='mb-2 text-xs text-slate-500'>
          Grundlage: die Top 5 der Ziel-Keywords eurer Money Pages (SERP-Abfragen alle 3 Tage), gewichtet mit Suchvolumen und üblicher Klickrate je Platz. Gespeichert seit {data.weeks[data.serpFrom]?.label ?? "–"}.
        </p>
        {chart.categories.length > 1 ? <MultiLineChart categories={chart.categories} series={chart.series} label='Sichtbarkeit je Domain und Woche' highlight={index - data.serpFrom} width={960} /> : <p className='text-sm text-slate-500'>Der Verlauf erscheint, sobald es SERP-Daten aus mindestens zwei Wochen gibt.</p>}
      </Card>

      <Card title={`Konkurrenten ${selection.week.label}`}>
        {!covered ? (
          <p className='text-slate-500'>Für {selection.week.label} gibt es noch keine SERP-Daten.</p>
        ) : (
          <div className='overflow-x-auto'>
            <table className='w-full min-w-[44rem] text-sm'>
              <thead className='border-b border-slate-200 text-left text-xs text-slate-500'>
                <tr>
                  <th className='px-2 py-2 font-medium'>Domain</th>
                  <th className='px-2 py-2 text-right font-medium'>Sichtbarkeit</th>
                  <th className='px-2 py-2 text-right font-medium'>{selection.baseWeek ? `zur ${selection.baseWeek.label}` : "±"}</th>
                  <th className='px-2 py-2 text-right font-medium'>Anteil</th>
                  <th className='px-2 py-2 text-right font-medium'>Keywords in Top 5</th>
                  <th className='px-2 py-2 text-right font-medium' title='Letzte Abfrage je Keyword'>Vor euch (aktuell)</th>
                  <th className='px-2 py-2 text-right font-medium'>Bester Platz</th>
                </tr>
              </thead>
              <tbody className='divide-y divide-slate-100'>
                {rows.map(({ domain, now, before, share }) => {
                  const expanded = open === domain.domain;
                  return (
                    <Fragment key={domain.domain}>
                      <tr className={domain.own ? "bg-blue-50 font-semibold text-blue-900" : "hover:bg-slate-50"}>
                        <td className='px-2 py-2'>
                          <button type='button' onClick={() => setOpen(expanded ? null : domain.domain)} aria-expanded={expanded} className='inline-flex max-w-full items-center gap-1 text-left hover:underline'>
                            {expanded ? <ChevronDown className='h-4 w-4 shrink-0' /> : <ChevronRight className='h-4 w-4 shrink-0' />}
                            <span className='truncate'>{domain.own ? `${domain.domain} (ihr)` : domain.domain}</span>
                            {domain.portal && <span className='ml-1 rounded bg-slate-100 px-1 text-[11px] font-normal text-slate-600'>Portal</span>}
                          </button>
                        </td>
                        <td className='px-2 py-2 text-right tabular-nums'>{now === null ? "–" : decimal(now)}</td>
                        <td className='px-2 py-2 text-right'>
                          <Delta now={now} before={before} />
                        </td>
                        <td className='px-2 py-2 text-right tabular-nums'>{Math.round(share * 100)} %</td>
                        <td className='px-2 py-2 text-right tabular-nums'>{number(domain.keywords[index] ?? 0)}</td>
                        <td className='px-2 py-2 text-right tabular-nums'>{domain.own ? "–" : `${number(domain.ahead)} von ${number(domain.current)}`}</td>
                        <td className='px-2 py-2 text-right tabular-nums'>{domain.ranks[0]?.rank ?? "–"}</td>
                      </tr>
                      {expanded && (
                        <tr>
                          <td colSpan={7} className='bg-slate-50 px-4 py-3'>
                            {domain.ranks.length ? (
                              <>
                                <p className='mb-1 text-xs text-slate-500'>Aktueller Stand (letzte Abfrage je Keyword), bester Platz zuerst{domain.current > domain.ranks.length ? ` – die ersten ${domain.ranks.length} von ${domain.current}` : ""}.</p>
                                <ul className='grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2'>
                                  {domain.ranks.map((rank) => (
                                    <li key={rank.pageId} className='flex items-center gap-2'>
                                      <span className='w-6 shrink-0 text-right font-semibold tabular-nums text-slate-900'>{rank.rank}</span>
                                      <button type='button' onClick={() => onOpenKeyword(rank.keyword, rank.pageId)} className='min-w-0 flex-1 truncate text-left text-slate-800 hover:text-blue-700 hover:underline'>
                                        {rank.keyword}
                                      </button>
                                      {!domain.own && <span className='shrink-0 text-xs text-slate-500'>ihr: {rank.ownRank ?? "nicht Top 10"}</span>}
                                    </li>
                                  ))}
                                </ul>
                              </>
                            ) : (
                              <p className='text-sm text-slate-500'>Aktuell in keinem Keyword in den Top 5.</p>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
