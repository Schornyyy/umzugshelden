"use client";

import { improvablePageForQuery, inKeywordScope, matchesKeywordFilter, type SeoKeywordFilter, type SeoKeywordScope } from "@/lib/seoKeywordReport";
import type { SeoCenterPage, SeoCenterRun, SeoKeywordReport, SeoKeywordRow } from "@/types/seo/SeoCenter";
import { ArrowDown, ArrowUp, LoaderCircle, RefreshCw, Sparkles } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { applyConfirmText, formatDecimal, formatNumber, formatPercent, RunState } from "./SeoUi";

export const KEYWORD_FILTERS: Array<{ key: SeoKeywordFilter; label: string; hint: string }> = [
  { key: "all", label: "Alle", hint: "Alle Suchanfragen mit Impressionen in den letzten 28 Tagen oder davor." },
  { key: "chances", label: "Chancen", hint: "Position 4–20 mit mindestens 10 Impressionen: mit gezielter Optimierung oft schnell auf Seite 1 oder in die Top 3." },
  { key: "winners", label: "Gewinner", hint: "Position hat sich um mindestens einen Platz verbessert." },
  { key: "losers", label: "Verlierer", hint: "Position hat sich um mindestens einen Platz verschlechtert." },
  { key: "new", label: "Neu", hint: "Erst in den letzten 28 Tagen aufgetaucht." },
  { key: "lost", label: "Verloren", hint: "Im Vorzeitraum sichtbar, jetzt ohne Impressionen." },
  { key: "noPage", label: "Ohne Zielseite", hint: "Nachfrage vorhanden, aber keine Seite ist darauf ausgerichtet und keine steht auf Seite 1 – Kandidat für neue Inhalte." },
  { key: "cannibal", label: "Kannibalisierung", hint: "Mehrere eigene Seiten teilen sich die Impressionen dieser Anfrage." },
];

export const KEYWORD_SCOPES: Array<{ key: SeoKeywordScope; label: string; hint: string }> = [
  { key: "money", label: "Kaufabsicht", hint: "Anfragen, mit denen wir direkt Geld verdienen – z. B. „entrümpelung olpe“, „umzugsfirma attendorn“." },
  { key: "info", label: "Information", hint: "Informationssuchen wie „sperrmüll anmelden“ – bringen Sichtbarkeit, aber selten Aufträge." },
  { key: "all", label: "Alle", hint: "Alle Suchanfragen inklusive Markensuchen." },
];

type SortKey = "impressions" | "clicks" | "position" | "change";
const PAGE_SIZE = 100;

function PositionChange({ row }: { row: SeoKeywordRow }) {
  if (row.position === null || row.previousPosition === null) return <span className='text-xs text-slate-400'>{row.previousPosition === null && row.position !== null ? "neu" : ""}</span>;
  const moved = Math.round((row.previousPosition - row.position) * 10) / 10;
  if (Math.abs(moved) < 0.5) return <span className='text-xs text-slate-400'>±0</span>;
  const better = moved > 0;
  return (
    <span className={`inline-flex items-center text-xs font-semibold ${better ? "text-emerald-700" : "text-red-700"}`}>
      {better ? <ArrowUp className='h-3 w-3' /> : <ArrowDown className='h-3 w-3' />}
      {formatDecimal(Math.abs(moved))}
    </span>
  );
}

export function keywordCounts(rows: SeoKeywordRow[], scope: SeoKeywordScope = "money") {
  const visible = rows.filter((row) => inKeywordScope(row, scope));
  return Object.fromEntries(KEYWORD_FILTERS.map((filter) => [filter.key, visible.filter((row) => matchesKeywordFilter(row, filter.key)).length])) as Record<SeoKeywordFilter, number>;
}

export default function SeoKeywordsPanel({
  report,
  loading,
  error,
  pages,
  userId,
  filter,
  scope,
  onFilter,
  onScope,
  onReload,
  run,
  improveDisabled,
  onImprove,
}: {
  report: SeoKeywordReport | null;
  loading: boolean;
  error: string;
  pages: SeoCenterPage[];
  userId: string;
  filter: SeoKeywordFilter;
  scope: SeoKeywordScope;
  onFilter: (filter: SeoKeywordFilter) => void;
  onScope: (scope: SeoKeywordScope) => void;
  onReload: () => void;
  run: SeoCenterRun | null;
  improveDisabled: boolean;
  /** Seiten neu analysieren (inkl. Search-Console-Anfragen) und umbauen. */
  onImprove: (pageIds: string[]) => void;
}) {
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortKey>("impressions");
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [requested, setRequested] = useState<Set<string>>(() => new Set());
  const pageByPath = useMemo(() => new Map(pages.map((page) => [page.path, page])), [pages]);
  const pageById = useMemo(() => new Map(pages.map((page) => [page.id, page])), [pages]);
  const rows = useMemo(() => report?.rows ?? [], [report]);
  const counts = useMemo(() => keywordCounts(rows, scope), [rows, scope]);
  const scopeTotals = useMemo(
    () => Object.fromEntries(KEYWORD_SCOPES.map((entry) => [entry.key, rows.filter((row) => inKeywordScope(row, entry.key) && row.impressions > 0).length])) as Record<SeoKeywordScope, number>,
    [rows],
  );

  const filtered = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase("de-DE");
    const change = (row: SeoKeywordRow) => (row.position !== null && row.previousPosition !== null ? row.previousPosition - row.position : -999);
    return rows
      .filter((row) => inKeywordScope(row, scope) && matchesKeywordFilter(row, filter) && (!needle || row.query.includes(needle)))
      .sort((left, right) =>
        sort === "clicks"
          ? right.clicks - left.clicks
          : sort === "position"
            ? (left.position ?? 999) - (right.position ?? 999)
            : sort === "change"
              ? Math.abs(change(right)) - Math.abs(change(left))
              : right.impressions - left.impressions || right.previousImpressions - left.previousImpressions,
      );
  }, [rows, scope, filter, search, sort]);

  // Seiten hinter den gefilterten Anfragen (laut Keyword vorgesehene Seite, sonst die rankende)
  const filteredPages = useMemo(() => {
    const unique = new Map<string, SeoCenterPage>();
    filtered.forEach((row) => {
      const page = improvablePageForQuery(row, pages);
      if (page) unique.set(page.id, page);
    });
    return [...unique.values()];
  }, [filtered, pages]);

  const improve = (targets: SeoCenterPage[], reason?: string) => {
    if (!targets.length || !window.confirm(applyConfirmText(targets, true, reason))) return;
    onImprove(targets.map((page) => page.id));
    setRequested((current) => new Set([...current, ...targets.map((page) => page.id)]));
  };

  const activeFilter = KEYWORD_FILTERS.find((entry) => entry.key === filter)!;
  const sortButton = (key: SortKey, label: string) => (
    <button type='button' onClick={() => setSort(key)} className={`font-semibold ${sort === key ? "text-slate-950 underline" : "text-slate-500 hover:text-slate-800"}`}>
      {label}
    </button>
  );

  return (
    <section className='space-y-4'>
      <div className='flex flex-wrap items-end justify-between gap-3'>
        <div>
          <h2 className='text-xl font-semibold text-slate-950'>Keywords aus der Search Console</h2>
          <p className='text-sm text-slate-500'>
            {report
              ? `Letzte ${report.days} Tage (${new Date(report.startDate).toLocaleDateString("de-DE")} – ${new Date(report.endDate).toLocaleDateString("de-DE")}) im Vergleich zu den ${report.days} Tagen davor · Stand ${new Date(report.generatedAt).toLocaleString("de-DE")}`
              : "Wird geladen …"}
          </p>
        </div>
        <button type='button' onClick={onReload} disabled={loading} className='inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 disabled:opacity-50'>
          {loading ? <LoaderCircle className='h-4 w-4 animate-spin' /> : <RefreshCw className='h-4 w-4' />} Aktualisieren
        </button>
      </div>

      {error && <p role='alert' className='rounded-lg bg-red-50 p-3 text-sm text-red-700'>{error}</p>}

      <div className='flex flex-wrap items-center gap-3'>
        <div role='radiogroup' aria-label='Suchabsicht' className='inline-flex rounded-lg border border-slate-200 bg-white p-1'>
          {KEYWORD_SCOPES.map((entry) => (
            <button
              key={entry.key}
              type='button'
              role='radio'
              aria-checked={scope === entry.key}
              title={entry.hint}
              onClick={() => {
                onScope(entry.key);
                setLimit(PAGE_SIZE);
              }}
              className={`rounded-md px-4 py-2 text-sm font-semibold ${scope === entry.key ? (entry.key === "money" ? "bg-emerald-700 text-white" : "bg-slate-900 text-white") : "text-slate-600 hover:bg-slate-100"}`}>
              {entry.label} <span className='font-normal opacity-75'>{formatNumber(scopeTotals[entry.key] ?? 0)}</span>
            </button>
          ))}
        </div>
        <p className='text-sm text-slate-600'>{KEYWORD_SCOPES.find((entry) => entry.key === scope)?.hint}</p>
      </div>

      <div className='flex flex-wrap gap-2'>
        {KEYWORD_FILTERS.map((entry) => (
          <button
            key={entry.key}
            type='button'
            title={entry.hint}
            onClick={() => {
              onFilter(entry.key);
              setLimit(PAGE_SIZE);
            }}
            className={`rounded-full border px-3 py-1.5 text-sm ${filter === entry.key ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-slate-400"}`}>
            {entry.label} <span className='opacity-70'>{formatNumber(counts[entry.key] ?? 0)}</span>
          </button>
        ))}
      </div>
      <p className='text-sm text-slate-600'>{activeFilter.hint}</p>

      <div className='flex flex-wrap items-center gap-4'>
        <input
          type='search'
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder='Suchanfrage filtern …'
          className='w-full max-w-sm rounded-md border border-slate-300 px-3 py-2 text-sm'
        />
        {filter !== "all" && filteredPages.length > 0 && (
          <button
            type='button'
            disabled={improveDisabled}
            onClick={() => improve(filteredPages, `Grund: Filter „${activeFilter.label}“${search.trim() ? ` mit „${search.trim()}“` : ""} – ${formatNumber(filtered.length)} Suchanfragen.`)}
            title='Alle Seiten zu den angezeigten Suchanfragen neu analysieren und umbauen'
            className='inline-flex items-center gap-2 rounded-md bg-violet-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50'>
            <Sparkles className='h-4 w-4' /> {filteredPages.length === 1 ? "Diese Seite" : `Alle ${formatNumber(filteredPages.length)} Seiten`} verbessern
          </button>
        )}
      </div>

      <div className='overflow-x-auto rounded-xl border border-slate-200 bg-white'>
        <table className='w-full min-w-[980px] text-left text-sm'>
          <thead className='border-b border-slate-200 bg-slate-50 text-xs'>
            <tr>
              <th className='px-4 py-3 font-semibold text-slate-500'>Suchanfrage</th>
              <th className='px-4 py-3'>{sortButton("position", "Position")}</th>
              <th className='px-4 py-3'>{sortButton("change", "Veränderung")}</th>
              <th className='px-4 py-3'>{sortButton("impressions", "Impressionen")}</th>
              <th className='px-4 py-3'>{sortButton("clicks", "Klicks")}</th>
              <th className='px-4 py-3 font-semibold text-slate-500'>CTR</th>
              <th className='px-4 py-3 font-semibold text-slate-500'>Rankende Seite</th>
              <th className='px-4 py-3 font-semibold text-slate-500'>Verbessern</th>
            </tr>
          </thead>
          <tbody className='divide-y divide-slate-100'>
            {filtered.slice(0, limit).map((row) => {
              const page = row.path ? pageByPath.get(row.path) : undefined;
              const target = row.targetPageId ? pageById.get(row.targetPageId) : undefined;
              const improvable = improvablePageForQuery(row, pages);
              return (
                <tr key={row.query} className='align-top hover:bg-slate-50'>
                  <td className='px-4 py-3 font-medium text-slate-900'>
                    {row.query}
                    {scope === "all" && row.intent === "money" && <span className='ml-2 rounded bg-emerald-100 px-1.5 py-0.5 text-xs text-emerald-800'>Kaufabsicht</span>}
                    {row.intent === "money" && !row.local && <span className='ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600' title='Kein Ort aus dem Einsatzgebiet erkannt'>kein Einsatzort</span>}
                    {row.pageCount >= 2 && !row.brand && <span className='ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-800'>{row.pageCount} Seiten</span>}
                  </td>
                  <td className='px-4 py-3 font-semibold'>{row.position === null ? "–" : formatDecimal(row.position)}</td>
                  <td className='px-4 py-3'><PositionChange row={row} /></td>
                  <td className='px-4 py-3'>
                    {formatNumber(row.impressions)}
                    <span className='ml-1 text-xs text-slate-400'>vorher {formatNumber(row.previousImpressions)}</span>
                  </td>
                  <td className='px-4 py-3'>{formatNumber(row.clicks)}</td>
                  <td className='px-4 py-3'>{row.impressions ? formatPercent(row.ctr) : "–"}</td>
                  <td className='max-w-xs px-4 py-3'>
                    {page ? (
                      <Link href={`/admin/${encodeURIComponent(userId)}/seo/${page.id}`} className='block truncate text-blue-700 hover:underline' title={page.path}>
                        {page.path}
                      </Link>
                    ) : (
                      <span className='block truncate text-slate-500' title={row.path ?? ""}>{row.path ?? "–"}</span>
                    )}
                    {target && target.path !== row.path && (
                      <span className='block truncate text-xs text-amber-700' title={target.path}>Zielseite laut Keyword: {target.path}</span>
                    )}
                  </td>
                  <td className='px-4 py-3'>
                    {improvable ? (
                      <>
                        <button
                          type='button'
                          disabled={improveDisabled}
                          onClick={() =>
                            improve(
                              [improvable],
                              `Anlass: Suchanfrage „${row.query}“ (${row.position === null ? "ohne Position" : `Ø Position ${formatDecimal(row.position)}`}, ${formatNumber(row.impressions)} Impressionen, ${formatNumber(row.clicks)} Klicks).`,
                            )
                          }
                          title={`${improvable.path} anhand der Top 5 und der echten Suchanfragen neu aufbauen`}
                          className='inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-violet-300 bg-violet-50 px-2.5 py-1 text-xs font-semibold text-violet-800 hover:bg-violet-100 disabled:opacity-50'>
                          <Sparkles className='h-3.5 w-3.5' /> {improvable.path === row.path ? "Seite verbessern" : "Zielseite verbessern"}
                        </button>
                        <div className='mt-1'>
                          <RunState run={run} requested={requested} pageId={improvable.id} userId={userId} />
                        </div>
                      </>
                    ) : (
                      <span className='text-xs text-slate-400' title={row.targetPageId || row.path ? "Die Seite ist nicht im Pagebuilder bearbeitbar oder nicht im SEO-Center erfasst." : "Keine eigene Seite ist auf diese Anfrage ausgerichtet – Kandidat für eine neue Seite (Autopilot)."}>
                        {row.targetPageId || row.path ? "nicht bearbeitbar" : "neue Seite nötig"}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!filtered.length && <p className='p-6 text-center text-sm text-slate-500'>{loading ? "Wird geladen …" : "Keine Suchanfragen für diesen Filter."}</p>}
      </div>
      {filtered.length > limit && (
        <button type='button' onClick={() => setLimit((value) => value + PAGE_SIZE)} className='rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700'>
          Weitere {Math.min(PAGE_SIZE, filtered.length - limit)} von {formatNumber(filtered.length - limit)} anzeigen
        </button>
      )}
    </section>
  );
}
