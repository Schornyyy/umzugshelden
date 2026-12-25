"use client";

import { checkSeoPageRankAction } from "@/actions/seoCenterActions";
import { getSeoSerpHistoryAction } from "@/actions/seoHistoryActions";
import { snapshotBefore } from "@/lib/seoInsights";
import { MIN_GAP_MS, SERP_FEATURE_LABELS } from "@/lib/seoSerpDiff";
import type { SerpHistoryView } from "@/types/seo/SeoInsights";
import { ArrowDown, ArrowUp, ExternalLink, LoaderCircle, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { authInput, button } from "../history/historyUi";

type Snapshot = SerpHistoryView["snapshots"][number];

const when = (at: number) => new Date(at).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const dayOf = (at: number) => new Date(at).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" });
const MATRIX_COLUMNS = 8;

const bestRank = (snapshot: Snapshot | null, domain: string) => snapshot?.top.filter((entry) => entry.domain === domain).reduce<number | null>((best, entry) => (best === null || entry.rank < best ? entry.rank : best), null) ?? null;
const depthOf = (snapshot: Snapshot | null) => Math.max(0, ...(snapshot?.top.map((entry) => entry.rank) ?? []));

/** Veränderung gegenüber der Vergleichsabfrage: Pfeil, „neu“ oder nichts. */
function Movement({ rank, before, compareDepth }: { rank: number; before: number | null; compareDepth: number }) {
  if (before === null) return rank <= compareDepth ? <span className='rounded bg-blue-50 px-1.5 py-0.5 text-[11px] font-semibold text-blue-800'>neu</span> : <span className='text-slate-300'>·</span>;
  const change = before - rank;
  if (!change) return <span className='text-xs text-slate-400'>±0</span>;
  const Icon = change > 0 ? ArrowUp : ArrowDown;
  return (
    <span className={`inline-flex items-center text-xs font-semibold ${change > 0 ? "text-emerald-700" : "text-red-700"}`} title={`vorher Platz ${before}`}>
      <Icon className='h-3 w-3' aria-hidden />
      {Math.abs(change)}
    </span>
  );
}

/** Gespeicherte Google-Ergebnisse eines Ziel-Keywords: Ergebnisseite je Abfrage und Verlauf der Top 10. */
export default function SerpViewer({ pageId }: { pageId: string }) {
  const [view, setView] = useState<SerpHistoryView | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await getSeoSerpHistoryAction({ ...(await authInput()), pageId });
      if (result.success) {
        setView(result.data);
        setSelected(null);
        setError("");
      } else setError(result.error);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setLoading(false);
    }
  }, [pageId]);

  useEffect(() => {
    void load();
  }, [load]);

  const snapshots = useMemo(() => (view?.snapshots ?? []).filter((snapshot) => snapshot.keyword === view?.keyword), [view]);
  const current = selected === null ? snapshots.at(-1) ?? null : snapshots.find((snapshot) => snapshot.at === selected) ?? null;
  const compare = current ? snapshotBefore(snapshots.filter((snapshot) => snapshot.at < current.at), current.at) : null;
  const compareDepth = depthOf(compare);
  const canRefresh = !snapshots.length || Date.now() - snapshots.at(-1)!.at >= MIN_GAP_MS;

  const refresh = async () => {
    setRefreshing(true);
    try {
      const result = await checkSeoPageRankAction({ ...(await authInput()), pageId });
      if (!result.success) setError(result.error);
      await load();
    } finally {
      setRefreshing(false);
    }
  };

  if (loading && !view) return <p className='flex items-center gap-2 text-sm text-slate-600'><LoaderCircle className='h-4 w-4 animate-spin' /> SERPs werden geladen …</p>;
  if (error && !view) return <p role='alert' className='rounded-md bg-red-50 p-3 text-sm text-red-700'>{error}</p>;
  if (!view) return null;

  const matrix = snapshots.slice(-MATRIX_COLUMNS);
  const domains = [...new Set(matrix.flatMap((snapshot) => snapshot.top.map((entry) => entry.domain)))]
    .map((domain) => ({ domain, latest: bestRank(matrix.at(-1) ?? null, domain) ?? 99, best: Math.min(...matrix.map((snapshot) => bestRank(snapshot, domain) ?? 99)) }))
    .sort((left, right) => left.latest - right.latest || left.best - right.best);

  return (
    <div className='space-y-4'>
      <div className='flex flex-wrap items-end gap-3'>
        <div className='min-w-0 flex-1'>
          <p className='text-xs text-slate-500'>Google-Suche (Desktop) aus Sicht des Ortes der Seite</p>
          <p className='truncate font-semibold text-slate-950'>„{view.keyword}“</p>
        </div>
        {snapshots.length > 0 && (
          <label className='inline-flex items-center gap-2 text-sm'>
            <span className='text-slate-600'>Abfrage</span>
            <select value={current?.at ?? ""} onChange={(event) => setSelected(Number(event.target.value))} className='rounded-md border border-slate-300 bg-white px-2 py-1.5'>
              {[...snapshots].reverse().map((snapshot) => (
                <option key={snapshot.at} value={snapshot.at}>{when(snapshot.at)}</option>
              ))}
            </select>
          </label>
        )}
        <button type='button' className={button} disabled={!canRefresh || refreshing} onClick={() => void refresh()} title={canRefresh ? "Neue Abfrage bei DataForSEO (etwa 0,2 Cent)" : "Die letzte Abfrage ist jünger als 2 Tage – die nächste kommt automatisch."}>
          {refreshing ? <LoaderCircle className='h-4 w-4 animate-spin' /> : <RefreshCw className='h-4 w-4' />} Jetzt abfragen
        </button>
      </div>
      {error && <p role='alert' className='rounded-md bg-red-50 p-3 text-sm text-red-700'>{error}</p>}

      {!current ? (
        <p className='rounded-lg border border-dashed border-slate-300 p-4 text-sm text-slate-600'>Für dieses Keyword ist noch keine Abfrage gespeichert. Das Rank-Tracking fragt Money Pages alle 3 Tage ab.</p>
      ) : (
        <>
          <div className='flex flex-wrap items-center gap-1.5 text-xs'>
            <span className='text-slate-500'>Auf der Ergebnisseite:</span>
            {current.features.length ? (
              current.features.map((feature) => <span key={feature} className='rounded-full bg-slate-100 px-2 py-0.5 text-slate-700'>{SERP_FEATURE_LABELS[feature] ?? feature}</span>)
            ) : (
              <span className='text-slate-500'>nur normale Treffer</span>
            )}
          </div>
          <div>
            <p className='mb-1 text-xs text-slate-500'>
              {compare ? `Pfeile: verglichen mit der Abfrage vom ${dayOf(compare.at)}.` : "Noch keine ältere Abfrage zum Vergleich."} {depthOf(current) <= 5 && "Diese Abfrage enthält nur die Top 5."}
            </p>
            <ol className='divide-y divide-slate-100 rounded-lg border border-slate-200'>
              {current.top.map((entry) => {
                const own = entry.domain === view.ownDomain;
                return (
                  <li key={`${entry.rank}-${entry.url}`} className={`flex gap-3 px-3 py-2.5 ${own ? "bg-blue-50" : ""}`}>
                    <span className='w-6 shrink-0 text-right text-lg font-semibold tabular-nums text-slate-900'>{entry.rank}</span>
                    <div className='min-w-0 flex-1'>
                      <p className='flex flex-wrap items-center gap-1.5 text-sm'>
                        <span className={`font-semibold ${own ? "text-blue-900" : "text-slate-900"}`}>{entry.domain}</span>
                        {own && <span className='rounded bg-blue-700 px-1.5 py-0.5 text-[11px] font-semibold text-white'>ihr</span>}
                        {entry.portal && <span className='rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600'>Portal</span>}
                      </p>
                      <p className='truncate text-sm text-slate-700'>{entry.title}</p>
                      {entry.url && (
                        <a href={entry.url} target='_blank' rel='noopener noreferrer nofollow' className='inline-flex max-w-full items-center gap-1 truncate text-xs text-slate-500 hover:text-blue-700'>
                          <span className='truncate'>{entry.url}</span> <ExternalLink className='h-3 w-3 shrink-0' />
                        </a>
                      )}
                    </div>
                    <span className='shrink-0 pt-1'>{compare && <Movement rank={entry.rank} before={bestRank(compare, entry.domain)} compareDepth={compareDepth} />}</span>
                  </li>
                );
              })}
            </ol>
            {current.ownRank === null && <p className='mt-2 text-sm text-slate-600'>Ihr steht in dieser Abfrage nicht in den Top 10.</p>}
          </div>

          {matrix.length > 1 && (
            <div>
              <h4 className='mb-1 text-sm font-semibold text-slate-900'>Verlauf der letzten {matrix.length} Abfragen</h4>
              <div className='overflow-x-auto'>
                <table className='w-full text-sm tabular-nums'>
                  <thead className='text-xs text-slate-500'>
                    <tr>
                      <th className='py-1 pr-3 text-left font-medium'>Domain</th>
                      {matrix.map((snapshot) => <th key={snapshot.at} className='px-1.5 py-1 text-center font-medium'>{dayOf(snapshot.at)}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {domains.slice(0, 15).map(({ domain }) => {
                      const own = domain === view.ownDomain;
                      return (
                        <tr key={domain} className={`border-t border-slate-100 ${own ? "bg-blue-50 font-semibold text-blue-900" : ""}`}>
                          <td className='max-w-48 truncate py-1 pr-3'>{own ? `${domain} (ihr)` : domain}</td>
                          {matrix.map((snapshot) => {
                            const rank = bestRank(snapshot, domain);
                            return (
                              <td key={snapshot.at} className={`px-1.5 py-1 text-center ${rank !== null && rank <= 3 ? "font-semibold text-slate-900" : "text-slate-600"}`}>
                                {rank ?? <span className='text-slate-300'>·</span>}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className='mt-1 text-xs text-slate-500'>Zahl = Platz der Domain; · = nicht unter den gespeicherten Treffern (bis Dezember 2026 nur Top 5).</p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
