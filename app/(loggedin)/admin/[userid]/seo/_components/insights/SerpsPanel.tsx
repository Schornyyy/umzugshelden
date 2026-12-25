"use client";

import { SERP_FEATURE_LABELS } from "@/lib/seoSerpDiff";
import type { SeoInsights, SerpKeywordRow } from "@/types/seo/SeoInsights";
import { Search } from "lucide-react";
import { useMemo, useState } from "react";
import { Pagination, Tile } from "../SeoUi";
import { number } from "./insightsUi";
import type { OpenKeyword } from "./InsightsOverview";

const has = (row: SerpKeywordRow, ...features: string[]) => features.some((feature) => row.features.includes(feature));

const FILTERS = [
  { key: "all", label: "Alle", test: () => true },
  { key: "top3", label: "Ihr in den Top 3", test: (row: SerpKeywordRow) => row.ownRank !== null && row.ownRank <= 3 },
  { key: "top10", label: "Ihr auf 4–10", test: (row: SerpKeywordRow) => row.ownRank !== null && row.ownRank > 3 },
  { key: "missing", label: "Nicht in den Top 10", test: (row: SerpKeywordRow) => row.ownRank === null },
  { key: "maps", label: "Mit Kartenblock", test: (row: SerpKeywordRow) => has(row, "local_pack", "map") },
  { key: "ai", label: "Mit KI-Übersicht", test: (row: SerpKeywordRow) => has(row, "ai_overview") },
] as const;
type FilterKey = (typeof FILTERS)[number]["key"];

const SHOWN_FEATURES = ["local_pack", "ai_overview", "people_also_ask", "paid"];
const day = (at: number) => new Date(at).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" });

function OwnRank({ row }: { row: SerpKeywordRow }) {
  const change = row.ownRankBefore === undefined ? null : row.ownRank !== null && row.ownRankBefore !== null ? row.ownRankBefore - row.ownRank : row.ownRank !== null ? "neu" : row.ownRankBefore !== null ? "raus" : null;
  return (
    <span className='inline-flex items-center gap-1.5'>
      <span className='font-semibold tabular-nums text-slate-900'>{row.ownRank ?? "–"}</span>
      {change === "neu" && <span className='rounded bg-blue-50 px-1 text-[11px] font-semibold text-blue-800'>neu</span>}
      {change === "raus" && <span className='rounded bg-slate-100 px-1 text-[11px] font-semibold text-slate-600'>raus</span>}
      {typeof change === "number" && change !== 0 && <span className={`text-xs font-semibold ${change > 0 ? "text-emerald-700" : "text-red-700"}`}>{change > 0 ? `▲${change}` : `▼${-change}`}</span>}
    </span>
  );
}

/** Alle abgefragten Ziel-Keywords mit aktueller Ergebnisseite – Klick öffnet SERP und Verlauf. */
export default function SerpsPanel({ data, onOpenKeyword }: { data: SeoInsights; onOpenKeyword: OpenKeyword }) {
  const [filter, setFilter] = useState<FilterKey>("all");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const rows = data.serpKeywords;

  const searched = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase("de-DE");
    return rows.filter((row) => !needle || row.keyword.toLocaleLowerCase("de-DE").includes(needle) || row.path.includes(needle) || row.leader?.includes(needle));
  }, [query, rows]);
  const filtered = useMemo(() => {
    const test = FILTERS.find((entry) => entry.key === filter)!.test;
    return searched.filter(test).sort((left, right) => (right.volume ?? -1) - (left.volume ?? -1) || (left.ownRank ?? 99) - (right.ownRank ?? 99));
  }, [filter, searched]);
  const visible = filtered.slice((page - 1) * pageSize, page * pageSize);
  const count = (key: FilterKey) => rows.filter(FILTERS.find((entry) => entry.key === key)!.test).length;
  const leaders = useMemo(() => {
    const map = new Map<string, number>();
    rows.forEach((row) => row.leader && map.set(row.leader, (map.get(row.leader) ?? 0) + 1));
    return [...map.entries()].sort((left, right) => right[1] - left[1]).slice(0, 5);
  }, [rows]);

  if (!rows.length) return <p className='rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-sm text-slate-600'>Noch keine SERPs gespeichert. Das Rank-Tracking fragt die Ziel-Keywords der Money Pages alle 3 Tage ab.</p>;

  return (
    <div className='space-y-4'>
      <section className='grid gap-3 sm:grid-cols-2 lg:grid-cols-4'>
        <Tile label='Abgefragte Keywords' value={number(rows.length)} hint='Ziel-Keywords der Money Pages' />
        <Tile label='Ihr in den Top 3' value={number(count("top3"))} hint={`auf 4–10: ${number(count("top10"))}`} />
        <Tile label='Nicht in den Top 10' value={number(count("missing"))} hint={`${Math.round((count("missing") / rows.length) * 100)} % der Keywords`} />
        <Tile label='Mit Kartenblock' value={number(count("maps"))} hint={`mit KI-Übersicht: ${number(count("ai"))}`} />
      </section>
      {leaders.length > 0 && (
        <p className='text-sm text-slate-600'>
          Am häufigsten auf Platz 1:{" "}
          {leaders.map(([domain, times], index) => (
            <span key={domain}>
              {index > 0 && ", "}
              <span className='font-semibold text-slate-900'>{domain}</span> ({times}×)
            </span>
          ))}
        </p>
      )}

      <section className='space-y-3 rounded-xl border border-slate-200 bg-white p-4'>
        <label className='relative block'>
          <Search className='pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400' aria-hidden />
          <input value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} placeholder='Keyword, Seite oder Domain suchen' className='w-full rounded-md border border-slate-300 py-2 pl-8 pr-3 text-sm' />
        </label>
        <div className='flex flex-wrap gap-1.5' role='group' aria-label='Filter'>
          {FILTERS.map((entry) => (
            <button key={entry.key} type='button' aria-pressed={filter === entry.key} onClick={() => { setFilter(entry.key); setPage(1); }} className={`rounded-full border px-3 py-1 text-sm ${filter === entry.key ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 text-slate-700 hover:bg-slate-50"}`}>
              {entry.label} <span className={filter === entry.key ? "text-white/70" : "text-slate-400"}>{number(searched.filter(entry.test).length)}</span>
            </button>
          ))}
        </div>
        <p className='text-xs text-slate-500'>Letzte Abfrage je Keyword (Google Desktop, aus Sicht des Ortes). Pfeile: euer Platz verglichen mit der Abfrage etwa eine Woche davor. Google mischt die Top 5 bei lokalen Suchen stark – „Feste Konkurrenz“ sind Domains, die in jeder der letzten drei Abfragen oben standen.</p>
        <div className='overflow-x-auto'>
          <table className='w-full min-w-[52rem] text-sm'>
            <thead className='border-b border-slate-200 text-left text-xs text-slate-500'>
              <tr>
                <th className='px-3 py-2 font-medium'>Keyword</th>
                <th className='px-3 py-2 font-medium'>Ihr</th>
                <th className='px-3 py-2 font-medium'>Platz 1</th>
                <th className='px-3 py-2 font-medium' title='In jeder der letzten (bis zu drei) Abfragen in den Top 5'>Feste Konkurrenz</th>
                <th className='px-3 py-2 font-medium'>Blöcke</th>
                <th className='px-3 py-2 text-right font-medium'>Suchvolumen</th>
                <th className='px-3 py-2 text-right font-medium'>Abgefragt</th>
              </tr>
            </thead>
            <tbody className='divide-y divide-slate-100'>
              {visible.map((row) => (
                <tr key={row.pageId} className='cursor-pointer hover:bg-slate-50' onClick={() => onOpenKeyword(row.keyword, row.pageId)}>
                  <td className='max-w-72 px-3 py-2'>
                    <button type='button' onClick={(event) => { event.stopPropagation(); onOpenKeyword(row.keyword, row.pageId); }} className='block max-w-full truncate text-left font-medium text-slate-900 hover:text-blue-700 hover:underline'>
                      {row.keyword}
                    </button>
                    <span className='block truncate text-xs text-slate-500'>{row.path}</span>
                  </td>
                  <td className='px-3 py-2'>
                    <OwnRank row={row} />
                  </td>
                  <td className='max-w-44 truncate px-3 py-2 text-slate-700'>{row.leader ?? "–"}</td>
                  <td className='max-w-52 truncate px-3 py-2 text-xs text-slate-600'>{row.steady.length ? row.steady.slice(0, 2).join(", ") + (row.steady.length > 2 ? ` +${row.steady.length - 2}` : "") : <span className='text-slate-400'>{row.snapshots < 2 ? "erst 1 Abfrage" : "wechselt ständig"}</span>}</td>
                  <td className='px-3 py-2'>
                    <span className='flex flex-wrap gap-1'>
                      {row.features.filter((feature) => SHOWN_FEATURES.includes(feature)).map((feature) => (
                        <span key={feature} className='rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-700'>{SERP_FEATURE_LABELS[feature]}</span>
                      ))}
                    </span>
                  </td>
                  <td className='px-3 py-2 text-right tabular-nums'>{row.volume === null ? <span className='text-slate-400'>–</span> : number(row.volume)}</td>
                  <td className='px-3 py-2 text-right text-xs tabular-nums text-slate-500'>{day(row.checkedAt)}</td>
                </tr>
              ))}
              {!visible.length && (
                <tr>
                  <td colSpan={7} className='px-3 py-8 text-center text-slate-500'>Keine Keywords für diese Auswahl.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <Pagination page={page} pageSize={pageSize} total={filtered.length} onPage={setPage} onPageSize={(size) => { setPageSize(size); setPage(1); }} />
      </section>
    </div>
  );
}
