"use client";

import { ORDINAL_BLUES } from "@/components/charts/chartColors";
import StackedBarChart from "@/components/charts/StackedBarChart";
import TrendLineChart from "@/components/charts/TrendLineChart";
import { compareKeyword, DISTRIBUTION } from "@/lib/seoInsights";
import { berlinDay } from "@/lib/seoGscData";
import { TASK_TITLES } from "@/lib/seoTasks";
import type { SeoInsights } from "@/types/seo/SeoInsights";
import { ChevronRight } from "lucide-react";
import { useMemo } from "react";
import type { SeoTab } from "../SeoTabs";
import type { SeoTodo } from "../SeoTodoList";
import { Card, Tile, Trend } from "../SeoUi";
import { againstText, decimal, Delta, number, position, RankChange, VISIBILITY_HELP, weekRange, type InsightSelection } from "./insightsUi";

export type OpenKeyword = (keyword: string, serpPageId?: string | null) => void;

/** Ranking-Verteilung: unten die besten Plätze (dunkel), oben die hinteren (hell). */
export function distributionSeries(data: SeoInsights) {
  return DISTRIBUTION.map((bucket, index) => ({ key: bucket.label, label: bucket.label, color: ORDINAL_BLUES[ORDINAL_BLUES.length - 1 - index], values: data.site.map((week) => week.distribution[index]) }));
}

export const weekCategories = (data: SeoInsights) => data.weeks.map((week) => ({ key: week.key, label: week.label, title: `${week.label} · ${weekRange(week)}` }));

/** Sichtbarkeit der eigenen Domain und der stärksten Anbieter (ohne Portale) in der Woche. */
export function shareRows(data: SeoInsights, index: number, base: number, includePortals = false) {
  const total = data.competitors.reduce((sum, domain) => sum + (domain.visibility[index] ?? 0), 0);
  return data.competitors
    .filter((domain) => domain.own || includePortals || !domain.portal)
    .map((domain) => ({ domain, now: domain.visibility[index] ?? null, before: base >= 0 ? domain.visibility[base] ?? null : null, share: total ? (domain.visibility[index] ?? 0) / total : 0 }))
    .sort((left, right) => (right.now ?? -1) - (left.now ?? -1));
}

const LinkButton = ({ onClick, children }: { onClick: () => void; children: string }) => (
  <button type='button' onClick={onClick} className='inline-flex items-center gap-1 text-sm font-semibold text-blue-700 hover:underline'>
    {children} <ChevronRight className='h-4 w-4' />
  </button>
);

export default function InsightsOverview({
  data,
  selection,
  todos,
  onNavigate,
  onOpenKeyword,
  onSelectWeek,
}: {
  data: SeoInsights;
  selection: InsightSelection;
  todos: SeoTodo[];
  onNavigate: (tab: SeoTab) => void;
  onOpenKeyword: OpenKeyword;
  onSelectWeek: (index: number) => void;
}) {
  const { index, base } = selection;
  const now = data.site[index];
  const before = base >= 0 ? data.site[base] : null;
  const against = againstText(selection);

  const movers = useMemo(() => {
    // Wie im Wochenvergleich: nur Suchen mit Kaufabsicht
    const compared = data.keywords.filter((keyword) => keyword.money).map((keyword) => compareKeyword(keyword, index, base)).filter((entry) => entry.status === "besser" || entry.status === "schlechter" || entry.status === "neu" || entry.status === "verloren");
    return {
      winners: compared.filter((entry) => entry.visibilityChange > 0).sort((left, right) => right.visibilityChange - left.visibilityChange).slice(0, 6),
      losers: compared.filter((entry) => entry.visibilityChange < 0).sort((left, right) => left.visibilityChange - right.visibilityChange).slice(0, 6),
    };
  }, [base, data.keywords, index]);

  const markers = useMemo(
    () =>
      data.events
        .filter((event) => event.type === "google-update")
        .map((event) => ({ date: data.weeks.find((week) => week.to >= berlinDay(event.at))?.from ?? "", label: "U", title: event.title }))
        .filter((marker) => marker.date),
    [data.events, data.weeks],
  );
  const labelOf = useMemo(() => new Map(data.weeks.map((week) => [week.from, week.label])), [data.weeks]);
  const allShares = shareRows(data, index, base);
  // Eigene Domain immer zeigen, dazu die stärksten Anbieter
  const shares = [...allShares.filter((row) => row.domain.own), ...allShares.filter((row) => !row.domain.own).slice(0, 5)];
  const top10 = (week: typeof now | null) => (week ? week.distribution[0] + week.distribution[1] : null);
  const tasks = todos.filter((todo) => todo.type === "task");
  const taskKinds = new Map<string, number>();
  tasks.forEach((todo) => todo.type === "task" && taskKinds.set(todo.row.task.kind, (taskKinds.get(todo.row.task.kind) ?? 0) + 1));

  return (
    <div className='space-y-4'>
      <section className='grid gap-4 rounded-xl border border-slate-200 bg-white p-5 lg:grid-cols-[minmax(0,15rem)_1fr]'>
        <div>
          <h2 className='text-sm font-medium text-slate-600'>Sichtbarkeit {selection.week.label}</h2>
          <p className='mt-1 text-5xl font-semibold text-slate-950'>{decimal(now.visibility)}</p>
          <p className='mt-2 text-sm'>
            <Trend current={now.visibility} previous={before?.visibility ?? null} against={against} />
          </p>
          <p className='mt-3 text-xs leading-5 text-slate-500'>≈ Klicks pro Monat bei den Plätzen dieser Woche.</p>
          <details className='mt-1 text-xs leading-5 text-slate-500'>
            <summary className='cursor-pointer select-none hover:text-slate-800'>Wie wird das berechnet?</summary>
            <p className='mt-1'>{VISIBILITY_HELP}</p>
          </details>
        </div>
        <div>
          <TrendLineChart
            points={data.weeks.map((week, weekIndex) => ({ date: week.from, value: data.site[weekIndex].visibility }))}
            label='Sichtbarkeit je Woche'
            format={(value) => decimal(value)}
            formatDate={(date) => labelOf.get(date) ?? date}
            markers={markers}
            width={640}
          />
          {markers.length > 0 && <p className='mt-1 text-xs text-slate-500'>U = Google-Update</p>}
        </div>
      </section>

      <section className='grid gap-3 sm:grid-cols-2 lg:grid-cols-4'>
        <Tile label={`Klicks ${selection.week.label}`} value={number(now.clicks)} hint={<Trend current={now.clicks} previous={before?.clicks ?? null} against={against} />} />
        <Tile label={`Impressionen ${selection.week.label}`} value={number(now.impressions)} hint={<Trend current={now.impressions} previous={before?.impressions ?? null} against={against} />} />
        <Tile label='Ø Position' value={position(now.position)} hint={<Trend current={now.position} previous={before?.position ?? null} lowerIsBetter unit='places' against={against} />} />
        <Tile label='Keywords in den Top 10' value={number(top10(now) ?? 0)} hint={<Trend current={top10(now)} previous={top10(before)} against={against} />} />
      </section>

      <Card title='Ranking-Verteilung je Woche' action={<span className='text-xs text-slate-500'>Klick auf eine Säule wählt die Woche</span>}>
        <p className='mb-2 text-xs text-slate-500'>Wie viele Suchanfragen auf welchen Plätzen stehen (Search Console, Ø Platz der Woche).</p>
        <StackedBarChart categories={weekCategories(data)} series={distributionSeries(data)} label='Ranking-Verteilung je Woche' highlight={index} onSelect={onSelectWeek} width={960} />
      </Card>

      <section className='grid gap-4 lg:grid-cols-2'>
        {(
          [
            { title: "Gewinner der Woche (Kaufabsicht)", list: movers.winners, empty: "Keine Keywords mit mehr Sichtbarkeit." },
            { title: "Verlierer der Woche (Kaufabsicht)", list: movers.losers, empty: "Keine Keywords mit weniger Sichtbarkeit." },
          ] as const
        ).map((block) => (
          <Card key={block.title} title={block.title} action={<LinkButton onClick={() => onNavigate("weekly")}>Wochenvergleich</LinkButton>}>
            {block.list.length ? (
              <ul className='divide-y divide-slate-100'>
                {block.list.map((entry) => (
                  <li key={entry.keyword.keyword} className='flex items-center gap-3 py-2'>
                    <button type='button' onClick={() => onOpenKeyword(entry.keyword.keyword, entry.keyword.serpPageId)} className='min-w-0 flex-1 truncate text-left font-medium text-slate-900 hover:text-blue-700 hover:underline'>
                      {entry.keyword.keyword}
                    </button>
                    <span className='shrink-0 text-xs tabular-nums text-slate-500'>
                      {position(entry.before?.[2])} → {position(entry.now?.[2])}
                    </span>
                    <span className='w-14 shrink-0 text-right'>
                      <RankChange change={entry.change} status={entry.status} />
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className='text-slate-500'>{block.empty}</p>
            )}
          </Card>
        ))}
      </section>

      <section className='grid gap-4 lg:grid-cols-2'>
        <Card title='Konkurrenz in euren Keywords' action={<LinkButton onClick={() => onNavigate("competitors")}>Konkurrenz</LinkButton>}>
          {shares.length && index >= data.serpFrom ? (
            <>
              <p className='mb-2 text-xs text-slate-500'>Sichtbarkeit in den Top 5 der Ziel-Keywords eurer Money Pages (SERP-Abfragen, ohne Portale).</p>
              <ul className='divide-y divide-slate-100'>
                {shares.map(({ domain, now: value, before: previous, share }) => (
                  <li key={domain.domain} className={`flex items-center gap-3 py-2 ${domain.own ? "font-semibold text-blue-900" : ""}`}>
                    <span className='min-w-0 flex-1 truncate'>{domain.own ? `${domain.domain} (ihr)` : domain.domain}</span>
                    <span className='w-14 shrink-0 text-right text-xs tabular-nums text-slate-500'>{Math.round(share * 100)} %</span>
                    <span className='w-14 shrink-0 text-right tabular-nums'>{value === null ? "–" : decimal(value)}</span>
                    <span className='w-14 shrink-0 text-right text-xs'>
                      <Delta now={value} before={previous} />
                    </span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className='text-slate-500'>Für diese Woche gibt es noch keine SERP-Abfragen (gespeichert ab {data.weeks[data.serpFrom]?.label ?? "–"}).</p>
          )}
        </Card>
        <Card title='Aufgaben' action={<LinkButton onClick={() => onNavigate("tasks")}>Alle Aufgaben</LinkButton>}>
          {todos.length ? (
            <>
              <p>
                <span className='text-2xl font-semibold text-slate-950'>{number(todos.length)}</span> offen
              </p>
              <ul className='mt-2 space-y-1 text-sm text-slate-600'>
                {[...taskKinds.entries()]
                  .sort((left, right) => right[1] - left[1])
                  .slice(0, 4)
                  .map(([kind, count]) => (
                    <li key={kind}>
                      {TASK_TITLES[kind as keyof typeof TASK_TITLES] ?? kind}: <span className='font-semibold text-slate-900'>{number(count)}</span>
                    </li>
                  ))}
                {todos.length > tasks.length && <li>Chancen aus Keywords: <span className='font-semibold text-slate-900'>{number(todos.length - tasks.length)}</span></li>}
              </ul>
            </>
          ) : (
            <p className='text-slate-500'>Keine offenen Aufgaben.</p>
          )}
        </Card>
      </section>
    </div>
  );
}
