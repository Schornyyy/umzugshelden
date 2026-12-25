"use client";

import { compareKeyword, type KeywordComparison } from "@/lib/seoInsights";
import type { SeoInsights } from "@/types/seo/SeoInsights";
import { ArrowDownUp, Download, ScanSearch, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { Pagination } from "../SeoUi";
import { decimal, number, position, RankChange, Sparkline, VISIBILITY_HELP, type InsightSelection } from "./insightsUi";
import type { OpenKeyword } from "./InsightsOverview";

export const RANKING_FILTERS = [
  { key: "all", label: "Mit Platz", test: (row: KeywordComparison) => row.now !== null },
  { key: "top3", label: "Top 3", test: (row: KeywordComparison) => row.now !== null && row.now[2] < 3.5 },
  { key: "top10", label: "Top 10", test: (row: KeywordComparison) => row.now !== null && row.now[2] < 10.5 },
  { key: "page2", label: "Seite 2 (11–20)", test: (row: KeywordComparison) => row.now !== null && row.now[2] >= 10.5 && row.now[2] < 20.5 },
  { key: "better", label: "Gewinner", test: (row: KeywordComparison) => row.status === "besser" },
  { key: "worse", label: "Verlierer", test: (row: KeywordComparison) => row.status === "schlechter" },
  { key: "new", label: "Neu", test: (row: KeywordComparison) => row.status === "neu" },
  { key: "lost", label: "Verloren", test: (row: KeywordComparison) => row.status === "verloren" },
  { key: "missing", label: "Nicht gefunden", test: (row: KeywordComparison) => row.now === null && Boolean(row.keyword.volume) },
] as const;
export type RankingFilter = (typeof RANKING_FILTERS)[number]["key"];
export const isRankingFilter = (value: string | null): value is RankingFilter => RANKING_FILTERS.some((filter) => filter.key === value);

const SORTS = {
  visibility: { label: "Sichtbarkeit", value: (row: KeywordComparison) => row.visibility, descending: true },
  position: { label: "Platz", value: (row: KeywordComparison) => row.now?.[2] ?? 999, descending: false },
  change: { label: "Veränderung", value: (row: KeywordComparison) => row.change ?? (row.status === "neu" ? 50 : row.status === "verloren" ? -50 : 0), descending: true },
  volume: { label: "Suchvolumen", value: (row: KeywordComparison) => row.keyword.volume ?? -1, descending: true },
  clicks: { label: "Klicks", value: (row: KeywordComparison) => row.now?.[0] ?? 0, descending: true },
  impressions: { label: "Impressionen", value: (row: KeywordComparison) => row.now?.[1] ?? 0, descending: true },
} as const;
type SortKey = keyof typeof SORTS;

const SPARK_WEEKS = 12;

function downloadCsv(rows: KeywordComparison[], weekLabel: string) {
  const header = ["Keyword", "Kaufabsicht", `Platz ${weekLabel}`, "Plätze besser", "Suchvolumen", "Klicks", "Impressionen", "Sichtbarkeit", "URL"];
  const lines = rows.map((row) =>
    [row.keyword.keyword, row.keyword.money ? "ja" : "nein", row.now ? String(row.now[2]).replace(".", ",") : "", row.change === null ? "" : String(row.change).replace(".", ","), row.keyword.volume ?? "", row.now?.[0] ?? "", row.now?.[1] ?? "", decimal(row.visibility), row.keyword.urls[0]?.[0] ?? ""]
      .map((cell) => `"${String(cell).replace(/"/gu, '""')}"`)
      .join(";"),
  );
  const blob = new Blob([`\uFEFF${[header.join(";"), ...lines].join("\n")}`], { type: "text/csv;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `rankings-${weekLabel.replace(/\s/gu, "")}.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
}

export default function RankingsTable({ data, selection, initialFilter = "all", onOpenKeyword }: { data: SeoInsights; selection: InsightSelection; initialFilter?: RankingFilter; onOpenKeyword: OpenKeyword }) {
  const [filter, setFilter] = useState<RankingFilter>(initialFilter);
  const [moneyOnly, setMoneyOnly] = useState(true);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("visibility");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const { index, base } = selection;

  const compared = useMemo(() => data.keywords.map((keyword) => compareKeyword(keyword, index, base)), [base, data.keywords, index]);
  const scoped = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase("de-DE");
    return compared.filter((row) => (!moneyOnly || row.keyword.money) && (!needle || row.keyword.keyword.includes(needle) || row.keyword.urls.some(([path]) => path.includes(needle))));
  }, [compared, moneyOnly, query]);
  const counts = useMemo(() => Object.fromEntries(RANKING_FILTERS.map((entry) => [entry.key, scoped.filter(entry.test).length])), [scoped]);
  const rows = useMemo(() => {
    const test = RANKING_FILTERS.find((entry) => entry.key === filter)!.test;
    const { value, descending } = SORTS[sort];
    return scoped.filter(test).sort((left, right) => (descending ? value(right) - value(left) : value(left) - value(right)) || right.visibility - left.visibility);
  }, [filter, scoped, sort]);
  const visible = rows.slice((page - 1) * pageSize, page * pageSize);
  const sparkFrom = Math.max(0, index - SPARK_WEEKS + 1);

  const header = (key: SortKey, align = "text-right") => (
    <th className={`px-3 py-2 font-medium ${align}`}>
      <button type='button' onClick={() => { setSort(key); setPage(1); }} className={`inline-flex items-center gap-1 hover:text-slate-900 ${sort === key ? "text-slate-900" : ""}`} aria-pressed={sort === key}>
        {SORTS[key].label}
        {sort === key && <ArrowDownUp className='h-3 w-3' aria-hidden />}
      </button>
    </th>
  );

  return (
    <section className='space-y-3 rounded-xl border border-slate-200 bg-white p-4'>
      <div className='flex flex-wrap items-center gap-2'>
        <label className='relative min-w-56 flex-1'>
          <Search className='pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400' aria-hidden />
          <input value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} placeholder='Keyword oder URL suchen' className='w-full rounded-md border border-slate-300 py-2 pl-8 pr-3 text-sm' />
        </label>
        <div role='group' aria-label='Suchanfragen' className='inline-flex rounded-md border border-slate-300 p-0.5 text-sm'>
          {[
            { value: true, label: "Mit Kaufabsicht" },
            { value: false, label: "Alle Suchanfragen" },
          ].map((option) => (
            <button key={option.label} type='button' aria-pressed={moneyOnly === option.value} onClick={() => { setMoneyOnly(option.value); setPage(1); }} className={`rounded px-3 py-1.5 font-medium ${moneyOnly === option.value ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`}>
              {option.label}
            </button>
          ))}
        </div>
        <button type='button' onClick={() => downloadCsv(rows, selection.week.label)} className='inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50'>
          <Download className='h-4 w-4' /> CSV
        </button>
      </div>
      <div className='flex flex-wrap gap-1.5' role='group' aria-label='Filter'>
        {RANKING_FILTERS.map((entry) => (
          <button key={entry.key} type='button' aria-pressed={filter === entry.key} onClick={() => { setFilter(entry.key); setPage(1); }} className={`rounded-full border px-3 py-1 text-sm ${filter === entry.key ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 text-slate-700 hover:bg-slate-50"}`}>
            {entry.label} <span className={filter === entry.key ? "text-white/70" : "text-slate-400"}>{number(counts[entry.key] ?? 0)}</span>
          </button>
        ))}
      </div>
      <p className='text-xs text-slate-500'>
        Plätze aus der Search Console (Ø der Woche {selection.week.label}, verglichen {selection.baseWeek ? `mit ${selection.baseWeek.label}` : "– keine Vorwoche"}). „Nicht gefunden“: recherchierte Keywords mit Suchvolumen, bei denen Google euch nicht zeigt.{" "}
        <span title={VISIBILITY_HELP} className='cursor-help underline decoration-dotted'>Sichtbarkeit?</span>
      </p>
      <div className='overflow-x-auto'>
        <table className='w-full min-w-[56rem] text-sm'>
          <thead className='border-b border-slate-200 text-left text-xs text-slate-500'>
            <tr>
              <th className='px-3 py-2 font-medium'>Keyword</th>
              {header("position")}
              {header("change")}
              <th className='px-3 py-2 font-medium'>Verlauf</th>
              {header("volume")}
              {header("clicks")}
              {header("impressions")}
              {header("visibility")}
              <th className='px-3 py-2 font-medium'>SERP</th>
            </tr>
          </thead>
          <tbody className='divide-y divide-slate-100'>
            {visible.map((row) => (
              <tr key={row.keyword.keyword} className='hover:bg-slate-50'>
                <td className='max-w-80 px-3 py-2'>
                  <button type='button' onClick={() => onOpenKeyword(row.keyword.keyword, row.keyword.serpPageId)} className='block max-w-full truncate text-left font-medium text-slate-900 hover:text-blue-700 hover:underline'>
                    {row.keyword.keyword}
                  </button>
                  <span className='block truncate text-xs text-slate-500'>
                    {row.keyword.urls[0]?.[0] ?? "keine eigene Seite gezeigt"}
                    {row.keyword.urls.length > 1 && <span className='ml-1 rounded bg-amber-50 px-1 text-amber-800'>+{row.keyword.urls.length - 1} Seiten</span>}
                  </span>
                </td>
                <td className='px-3 py-2 text-right font-semibold tabular-nums text-slate-900'>{position(row.now?.[2])}</td>
                <td className='px-3 py-2 text-right'>
                  <RankChange change={row.change} status={row.status} />
                </td>
                <td className='px-3 py-2'>
                  <Sparkline values={row.keyword.weeks.slice(sparkFrom, index + 1).map((cell) => cell?.[2] ?? null)} highlight={index - sparkFrom} />
                </td>
                <td className='px-3 py-2 text-right tabular-nums'>{row.keyword.volume === null ? <span className='text-slate-400'>–</span> : number(row.keyword.volume)}</td>
                <td className='px-3 py-2 text-right tabular-nums'>{row.now ? number(row.now[0]) : "–"}</td>
                <td className='px-3 py-2 text-right tabular-nums'>{row.now ? number(row.now[1]) : "–"}</td>
                <td className='px-3 py-2 text-right tabular-nums'>{row.visibility ? decimal(row.visibility) : "–"}</td>
                <td className='px-3 py-2'>
                  {row.keyword.serpPageId ? (
                    <button type='button' onClick={() => onOpenKeyword(row.keyword.keyword, row.keyword.serpPageId)} className='inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline' title='Gespeicherte Google-Ergebnisse ansehen'>
                      <ScanSearch className='h-4 w-4' /> ansehen
                    </button>
                  ) : (
                    <span className='text-xs text-slate-400'>–</span>
                  )}
                </td>
              </tr>
            ))}
            {!visible.length && (
              <tr>
                <td colSpan={9} className='px-3 py-8 text-center text-slate-500'>Keine Keywords für diese Auswahl.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <Pagination page={page} pageSize={pageSize} total={rows.length} onPage={setPage} onPageSize={(size) => { setPageSize(size); setPage(1); }} />
    </section>
  );
}
