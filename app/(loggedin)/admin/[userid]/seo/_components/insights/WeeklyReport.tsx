"use client";

import { compareKeyword, DISTRIBUTION, type KeywordComparison } from "@/lib/seoInsights";
import { berlinDay } from "@/lib/seoGscData";
import type { InsightPage, SeoInsights, WeekCell } from "@/types/seo/SeoInsights";
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { EVENT_LABELS } from "../history/historyUi";
import { Card, Tile, Trend } from "../SeoUi";
import { againstText, decimal, Delta, number, position, RankChange, weekTitle, type InsightSelection } from "./insightsUi";
import { shareRows, type OpenKeyword } from "./InsightsOverview";
import type { RankingFilter } from "./RankingsTable";

const LIST_LIMIT = 10;

function KeywordList({ title, hint, rows, filter, onOpenKeyword, onShowAll }: { title: string; hint: string; rows: KeywordComparison[]; filter: RankingFilter; onOpenKeyword: OpenKeyword; onShowAll: (filter: RankingFilter) => void }) {
  return (
    <Card
      title={`${title} (${number(rows.length)})`}
      action={
        rows.length > LIST_LIMIT ? (
          <button type='button' onClick={() => onShowAll(filter)} className='inline-flex items-center gap-1 text-sm font-semibold text-blue-700 hover:underline'>
            Alle <ChevronRight className='h-4 w-4' />
          </button>
        ) : undefined
      }>
      <p className='-mt-1 mb-2 text-xs text-slate-500'>{hint}</p>
      {rows.length ? (
        <table className='w-full text-sm'>
          <thead className='text-left text-xs text-slate-500'>
            <tr>
              <th className='py-1 font-medium'>Keyword</th>
              <th className='py-1 text-right font-medium'>Platz</th>
              <th className='py-1 text-right font-medium'>±</th>
              <th className='py-1 text-right font-medium'>Sichtbarkeit</th>
            </tr>
          </thead>
          <tbody className='divide-y divide-slate-100'>
            {rows.slice(0, LIST_LIMIT).map((row) => (
              <tr key={row.keyword.keyword}>
                <td className='py-1.5 pr-2'>
                  <button type='button' onClick={() => onOpenKeyword(row.keyword.keyword, row.keyword.serpPageId)} className='block max-w-full break-words text-left font-medium text-slate-900 hover:text-blue-700 hover:underline'>
                    {row.keyword.keyword}
                  </button>
                </td>
                <td className='whitespace-nowrap py-1.5 text-right text-xs tabular-nums text-slate-600'>
                  {position(row.before?.[2])} → <span className='font-semibold text-slate-900'>{position(row.now?.[2])}</span>
                </td>
                <td className='w-14 py-1.5 text-right'>
                  <RankChange change={row.change} status={row.status} />
                </td>
                <td className={`w-20 py-1.5 text-right text-xs font-semibold tabular-nums ${row.visibilityChange > 0 ? "text-emerald-700" : "text-red-700"}`}>
                  {Math.abs(row.visibilityChange) < 0.05 ? "<0,1" : `${row.visibilityChange > 0 ? "+" : "−"}${decimal(Math.abs(row.visibilityChange))}`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className='text-slate-500'>Keine.</p>
      )}
    </Card>
  );
}

type PageMove = { page: InsightPage; now: WeekCell | null; before: WeekCell | null; clicks: number; impressions: number };

function PageList({ title, rows, userId }: { title: string; rows: PageMove[]; userId: string }) {
  return (
    <Card title={title}>
      {rows.length ? (
        <table className='w-full text-sm'>
          <thead className='text-left text-xs text-slate-500'>
            <tr>
              <th className='py-1 font-medium'>Seite</th>
              <th className='py-1 text-right font-medium'>Klicks</th>
              <th className='py-1 text-right font-medium'>Impressionen</th>
              <th className='py-1 text-right font-medium'>Ø Platz</th>
            </tr>
          </thead>
          <tbody className='divide-y divide-slate-100'>
            {rows.map(({ page, now, before }) => (
              <tr key={page.path}>
                <td className='max-w-0 py-1.5 pr-2'>
                  {page.pageId ? (
                    <Link href={`/admin/${encodeURIComponent(userId)}/seo/${encodeURIComponent(page.pageId)}`} className='line-clamp-2 font-medium text-slate-900 hover:text-blue-700 hover:underline'>{page.name}</Link>
                  ) : (
                    <span className='line-clamp-2 font-medium text-slate-900'>{page.name}</span>
                  )}
                  <span className='block truncate text-xs text-slate-500'>{page.path}</span>
                </td>
                <td className='whitespace-nowrap py-1.5 text-right text-xs tabular-nums'>
                  {number(before?.[0] ?? 0)} → <span className='font-semibold text-slate-900'>{number(now?.[0] ?? 0)}</span>
                </td>
                <td className='w-24 py-1.5 text-right text-xs'>
                  <Delta now={now?.[1] ?? 0} before={before?.[1] ?? 0} />
                </td>
                <td className='whitespace-nowrap py-1.5 text-right text-xs tabular-nums text-slate-600'>
                  {position(before?.[2])} → <span className='font-semibold text-slate-900'>{position(now?.[2])}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className='text-slate-500'>Keine.</p>
      )}
    </Card>
  );
}

/** Wochenbericht: alles, was sich zwischen zwei Kalenderwochen verändert hat. */
export default function WeeklyReport({ data, selection, userId, onOpenKeyword, onShowRankings }: { data: SeoInsights; selection: InsightSelection; userId: string; onOpenKeyword: OpenKeyword; onShowRankings: (filter: RankingFilter) => void }) {
  const [moneyOnly, setMoneyOnly] = useState(true);
  const { index, base } = selection;
  const now = data.site[index];
  const before = base >= 0 ? data.site[base] : null;
  const against = againstText(selection);

  const keywords = useMemo(() => {
    const compared = data.keywords.filter((keyword) => !moneyOnly || keyword.money).map((keyword) => compareKeyword(keyword, index, base));
    const byGain = (left: KeywordComparison, right: KeywordComparison) => right.visibilityChange - left.visibilityChange;
    return {
      winners: compared.filter((row) => row.status === "besser").sort(byGain),
      losers: compared.filter((row) => row.status === "schlechter").sort((left, right) => -byGain(left, right)),
      fresh: compared.filter((row) => row.status === "neu").sort(byGain),
      lost: compared.filter((row) => row.status === "verloren").sort((left, right) => -byGain(left, right)),
    };
  }, [base, data.keywords, index, moneyOnly]);

  const pages = useMemo(() => {
    const moves: PageMove[] = data.pages
      .filter((page) => !moneyOnly || page.money)
      .map((page) => {
        const current = page.weeks[index] ?? null;
        const previous = base >= 0 ? page.weeks[base] ?? null : null;
        return { page, now: current, before: previous, clicks: (current?.[0] ?? 0) - (previous?.[0] ?? 0), impressions: (current?.[1] ?? 0) - (previous?.[1] ?? 0) };
      })
      .filter((move) => move.now || move.before);
    const score = (move: PageMove) => move.clicks * 20 + move.impressions;
    return {
      up: moves.filter((move) => score(move) > 0).sort((left, right) => score(right) - score(left)).slice(0, 8),
      down: moves.filter((move) => score(move) < 0).sort((left, right) => score(left) - score(right)).slice(0, 8),
    };
  }, [base, data.pages, index, moneyOnly]);

  const competitors = index >= data.serpFrom && base >= data.serpFrom
    ? shareRows(data, index, base, true)
        .filter((row) => row.now !== null && row.before !== null && Math.abs(row.now - row.before) >= 0.5)
        .sort((left, right) => Math.abs(right.now! - right.before!) - Math.abs(left.now! - left.before!))
        .slice(0, 8)
    : [];

  const events = data.events
    .filter((event) => {
      const start = berlinDay(event.at);
      const end = event.endAt ? berlinDay(event.endAt) : start;
      return start <= selection.week.to && end >= selection.week.from;
    })
    .sort((left, right) => left.at - right.at);
  // Gleichartige Ereignisse (z. B. 300 eigene Änderungen) zu einer Zeile zusammenfassen
  const eventGroups = [...events.reduce((groups, event) => {
    const key = `${event.type}|${event.title}`;
    const group = groups.get(key) ?? { event, paths: [] as string[], first: event.at, last: event.at };
    if (event.path !== "*" && !group.paths.includes(event.path)) group.paths.push(event.path);
    group.last = Math.max(group.last, event.at);
    groups.set(key, group);
    return groups;
  }, new Map<string, { event: (typeof events)[number]; paths: string[]; first: number; last: number }>()).values()];
  const pageName = new Map(data.pages.map((page) => [page.path, page.name]));
  const top = (week: typeof now | null, buckets: number) => (week ? week.distribution.slice(0, buckets).reduce((sum, value) => sum + value, 0) : null);

  if (!selection.baseWeek) return <p className='rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-sm text-slate-600'>Für {selection.week.label} gibt es keine Vergleichswoche – bitte eine spätere Woche wählen.</p>;

  return (
    <div className='space-y-4'>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <h2 className='text-lg font-semibold text-slate-950'>
          {weekTitle(selection.week)} im Vergleich zur {selection.baseWeek.label}
        </h2>
        <div role='group' aria-label='Suchanfragen' className='inline-flex rounded-md border border-slate-300 bg-white p-0.5 text-sm'>
          {[
            { value: true, label: "Mit Kaufabsicht" },
            { value: false, label: "Alles" },
          ].map((option) => (
            <button key={option.label} type='button' aria-pressed={moneyOnly === option.value} onClick={() => setMoneyOnly(option.value)} className={`rounded px-3 py-1.5 font-medium ${moneyOnly === option.value ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`}>
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <section className='grid gap-3 sm:grid-cols-3 lg:grid-cols-6'>
        <Tile label='Sichtbarkeit' value={decimal(now.visibility)} hint={<Trend current={now.visibility} previous={before?.visibility ?? null} against={against} />} />
        <Tile label='Klicks' value={number(now.clicks)} hint={<Trend current={now.clicks} previous={before?.clicks ?? null} against={against} />} />
        <Tile label='Impressionen' value={number(now.impressions)} hint={<Trend current={now.impressions} previous={before?.impressions ?? null} against={against} />} />
        <Tile label='Ø Position' value={position(now.position)} hint={<Trend current={now.position} previous={before?.position ?? null} lowerIsBetter unit='places' against={against} />} />
        <Tile label='Keywords Top 10' value={number(top(now, 2) ?? 0)} hint={<Trend current={top(now, 2)} previous={top(before, 2)} against={against} />} />
        <Tile label='Keywords Top 3' value={number(top(now, 1) ?? 0)} hint={<Trend current={top(now, 1)} previous={top(before, 1)} against={against} />} />
      </section>
      <p className='-mt-2 text-xs text-slate-500'>Kacheln: ganze Website (alle Suchanfragen). Listen darunter: {moneyOnly ? "nur Suchanfragen mit Kaufabsicht und Money Pages" : "alle Suchanfragen und Seiten"}.</p>

      <Card title='Ranking-Verteilung'>
        <table className='w-full max-w-xl text-sm tabular-nums'>
          <thead className='text-left text-xs text-slate-500'>
            <tr>
              <th className='py-1 font-medium'>Plätze</th>
              <th className='py-1 text-right font-medium'>{selection.baseWeek.label}</th>
              <th className='py-1 text-right font-medium'>{selection.week.label}</th>
              <th className='py-1 text-right font-medium'>±</th>
            </tr>
          </thead>
          <tbody className='divide-y divide-slate-100'>
            {DISTRIBUTION.map((bucket, bucketIndex) => {
              const value = now.distribution[bucketIndex];
              const previous = before?.distribution[bucketIndex] ?? 0;
              const diff = value - previous;
              // Mehr Keywords vorne ist gut, hinten ist neutral
              return (
                <tr key={bucket.label}>
                  <td className='py-1.5'>{bucket.label}</td>
                  <td className='py-1.5 text-right text-slate-600'>{number(previous)}</td>
                  <td className='py-1.5 text-right font-semibold text-slate-900'>{number(value)}</td>
                  <td className={`py-1.5 text-right font-semibold ${diff === 0 ? "text-slate-400" : bucketIndex < 2 ? (diff > 0 ? "text-emerald-700" : "text-red-700") : "text-slate-600"}`}>
                    {diff > 0 ? `+${diff}` : diff < 0 ? `−${-diff}` : "±0"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>

      <section className='grid gap-4 lg:grid-cols-2'>
        <KeywordList title='Gewinner' hint='Mindestens einen Platz besser, sortiert nach gewonnener Sichtbarkeit.' rows={keywords.winners} filter='better' onOpenKeyword={onOpenKeyword} onShowAll={onShowRankings} />
        <KeywordList title='Verlierer' hint='Mindestens einen Platz schlechter, sortiert nach verlorener Sichtbarkeit.' rows={keywords.losers} filter='worse' onOpenKeyword={onOpenKeyword} onShowAll={onShowRankings} />
        <KeywordList title='Neue Keywords' hint={`In der ${selection.week.label} gezeigt, in der ${selection.baseWeek.label} nicht.`} rows={keywords.fresh} filter='new' onOpenKeyword={onOpenKeyword} onShowAll={onShowRankings} />
        <KeywordList title='Verlorene Keywords' hint={`In der ${selection.baseWeek.label} gezeigt, in der ${selection.week.label} nicht.`} rows={keywords.lost} filter='lost' onOpenKeyword={onOpenKeyword} onShowAll={onShowRankings} />
      </section>

      <section className='grid gap-4 lg:grid-cols-2'>
        <PageList title='Seiten im Aufwind' rows={pages.up} userId={userId} />
        <PageList title='Seiten mit Verlusten' rows={pages.down} userId={userId} />
      </section>

      <section className='grid gap-4 lg:grid-cols-2'>
        <Card title='Konkurrenz: größte Veränderungen'>
          {competitors.length ? (
            <ul className='divide-y divide-slate-100'>
              {competitors.map(({ domain, now: value, before: previous }) => (
                <li key={domain.domain} className={`flex items-center gap-3 py-1.5 ${domain.own ? "font-semibold text-blue-900" : ""}`}>
                  <span className='min-w-0 flex-1 truncate'>
                    {domain.own ? `${domain.domain} (ihr)` : domain.domain}
                    {domain.portal && <span className='ml-1.5 rounded bg-slate-100 px-1 text-[11px] font-normal text-slate-600'>Portal</span>}
                  </span>
                  <span className='text-xs tabular-nums text-slate-500'>
                    {decimal(previous!)} → <span className='font-semibold text-slate-900'>{decimal(value!)}</span>
                  </span>
                  <span className='w-14 text-right text-xs'>
                    <Delta now={value} before={previous} />
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className='text-slate-500'>{index < data.serpFrom || base < data.serpFrom ? `SERP-Daten gibt es erst ab ${data.weeks[data.serpFrom]?.label ?? "–"}.` : "Keine nennenswerten Veränderungen."}</p>
          )}
        </Card>
        <Card title='Was ist in der Woche passiert?'>
          {eventGroups.length ? (
            <ul className='divide-y divide-slate-100'>
              {eventGroups.slice(0, 15).map(({ event, paths, first, last }) => {
                const label = EVENT_LABELS[event.type] ?? { text: event.type, tone: "bg-slate-100 text-slate-700" };
                const dayText = (at: number) => new Date(at).toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit" });
                return (
                  <li key={`${event.type}-${event.title}`} className='py-1.5'>
                    <span className='text-xs text-slate-500'>{berlinDay(first) === berlinDay(last) ? dayText(first) : `${dayText(first)} – ${dayText(last)}`}</span>{" "}
                    <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${label.tone}`}>{label.text}</span>{" "}
                    <span className='text-slate-800'>{event.title}</span>
                    {paths.length === 1 && <span className='block truncate text-xs text-slate-500'>{pageName.get(paths[0]) ?? paths[0]}</span>}
                    {paths.length > 1 && (
                      <details className='text-xs text-slate-500'>
                        <summary className='cursor-pointer select-none hover:text-slate-800'>{number(paths.length)} Seiten</summary>
                        <p className='mt-1 leading-5'>{paths.map((path) => pageName.get(path) ?? path).join(" · ")}</p>
                      </details>
                    )}
                  </li>
                );
              })}
              {eventGroups.length > 15 && <li className='py-1.5 text-xs text-slate-500'>und {eventGroups.length - 15} weitere Arten</li>}
            </ul>
          ) : (
            <p className='text-slate-500'>Keine eigenen Änderungen, Google-Updates oder Index-Ereignisse gespeichert.</p>
          )}
        </Card>
      </section>
    </div>
  );
}
