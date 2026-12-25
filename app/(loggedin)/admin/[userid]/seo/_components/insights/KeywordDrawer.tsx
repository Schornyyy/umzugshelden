"use client";

import TrendLineChart from "@/components/charts/TrendLineChart";
import { compareKeyword } from "@/lib/seoInsights";
import { keywordIntent } from "@/lib/seoIntent";
import type { SeoInsights } from "@/types/seo/SeoInsights";
import { X } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef } from "react";
import { decimal, number, position, RankChange, type InsightSelection } from "./insightsUi";
import SerpViewer from "./SerpViewer";

/** Seitenleiste zu einem Keyword: Platzverlauf (Search Console), eigene Ranking-URLs und gespeicherte SERPs. */
export default function KeywordDrawer({
  data,
  selection,
  keyword,
  serpPageId,
  userId,
  onClose,
}: {
  data: SeoInsights;
  selection: InsightSelection;
  keyword: string;
  serpPageId: string | null;
  userId: string;
  onClose: () => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const entry = useMemo(() => data.keywords.find((item) => item.keyword === keyword.toLocaleLowerCase("de-DE").trim()) ?? null, [data.keywords, keyword]);
  const compared = entry ? compareKeyword(entry, selection.index, selection.base) : null;
  const pageIdOf = useMemo(() => new Map(data.pages.flatMap((page) => (page.pageId ? [[page.path, page.pageId] as const] : []))), [data.pages]);
  const serpRow = data.serpKeywords.find((row) => row.pageId === (serpPageId ?? entry?.serpPageId));
  const pageId = serpPageId ?? entry?.serpPageId ?? null;
  const labelOf = useMemo(() => new Map(data.weeks.map((week) => [week.from, week.label])), [data.weeks]);
  const money = entry?.money ?? keywordIntent(keyword) === "money";

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className='fixed inset-0 z-40 flex justify-end' role='dialog' aria-modal='true' aria-label={`Keyword ${keyword}`}>
      <button type='button' aria-label='Schließen' className='absolute inset-0 bg-slate-900/30' onClick={onClose} tabIndex={-1} />
      <div className='relative flex h-full w-full max-w-3xl flex-col overflow-y-auto bg-white shadow-2xl'>
        <header className='sticky top-0 z-10 flex items-start gap-3 border-b border-slate-200 bg-white px-5 py-4'>
          <div className='min-w-0 flex-1'>
            <p className='text-xs text-slate-500'>Keyword</p>
            <h2 className='truncate text-xl font-semibold text-slate-950'>{keyword}</h2>
            <p className='mt-1 flex flex-wrap gap-1.5 text-xs'>
              <span className={`rounded-full px-2 py-0.5 ${money ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>{money ? "Kaufabsicht" : "Info-Suche"}</span>
              {entry?.volume ? <span className='rounded-full bg-slate-100 px-2 py-0.5 text-slate-700'>{number(entry.volume)} Suchen/Monat</span> : <span className='rounded-full bg-slate-100 px-2 py-0.5 text-slate-500'>Suchvolumen nicht recherchiert</span>}
              {entry?.cpc ? <span className='rounded-full bg-slate-100 px-2 py-0.5 text-slate-700'>Klickpreis {entry.cpc.toLocaleString("de-DE", { style: "currency", currency: "EUR" })}</span> : null}
            </p>
          </div>
          <button ref={closeRef} type='button' onClick={onClose} className='rounded-md p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900' aria-label='Schließen'>
            <X className='h-5 w-5' />
          </button>
        </header>

        <div className='space-y-6 px-5 py-5'>
          {entry && compared ? (
            <section className='space-y-3'>
              <div className='grid grid-cols-2 gap-3 sm:grid-cols-4'>
                <div className='rounded-lg bg-slate-50 p-3'>
                  <p className='text-xs text-slate-500'>Platz {selection.week.label}</p>
                  <p className='text-2xl font-semibold text-slate-950'>{position(compared.now?.[2])}</p>
                  <p className='text-xs'>
                    <RankChange change={compared.change} status={compared.status} /> {selection.baseWeek && <span className='text-slate-500'>zur {selection.baseWeek.label}</span>}
                  </p>
                </div>
                <div className='rounded-lg bg-slate-50 p-3'>
                  <p className='text-xs text-slate-500'>Klicks</p>
                  <p className='text-2xl font-semibold text-slate-950'>{compared.now ? number(compared.now[0]) : "–"}</p>
                </div>
                <div className='rounded-lg bg-slate-50 p-3'>
                  <p className='text-xs text-slate-500'>Impressionen</p>
                  <p className='text-2xl font-semibold text-slate-950'>{compared.now ? number(compared.now[1]) : "–"}</p>
                </div>
                <div className='rounded-lg bg-slate-50 p-3'>
                  <p className='text-xs text-slate-500'>Sichtbarkeit</p>
                  <p className='text-2xl font-semibold text-slate-950'>{compared.visibility ? decimal(compared.visibility) : "–"}</p>
                </div>
              </div>
              <div>
                <h3 className='text-sm font-semibold text-slate-900'>Platz je Woche (Search Console)</h3>
                <TrendLineChart
                  points={data.weeks.map((week, index) => ({ date: week.from, value: entry.weeks[index]?.[2] ?? null }))}
                  label={`Platz für ${keyword} je Woche`}
                  invert
                  format={(value) => position(value)}
                  formatDate={(date) => labelOf.get(date) ?? date}
                  width={640}
                />
                <p className='text-xs text-slate-500'>Oben = besser. Lücken: Google hat euch in der Woche dafür nicht gezeigt.</p>
              </div>
              <div>
                <h3 className='text-sm font-semibold text-slate-900'>Eigene Seiten dafür (letzte 4 Wochen)</h3>
                {entry.urls.length ? (
                  <ul className='mt-1 divide-y divide-slate-100 text-sm'>
                    {entry.urls.map(([path, impressions]) => {
                      const id = pageIdOf.get(path);
                      return (
                        <li key={path} className='flex items-center gap-3 py-1.5'>
                          {id ? (
                            <Link href={`/admin/${encodeURIComponent(userId)}/seo/${encodeURIComponent(id)}`} className='min-w-0 flex-1 truncate text-blue-700 hover:underline'>{path}</Link>
                          ) : (
                            <span className='min-w-0 flex-1 truncate'>{path}</span>
                          )}
                          <span className='shrink-0 text-xs text-slate-500'>{impressions ? `${number(impressions)} Impressionen` : "zuständige Seite (noch nicht gezeigt)"}</span>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className='text-sm text-slate-500'>Keine eigene Seite gezeigt.</p>
                )}
                {entry.urls.filter(([, impressions]) => impressions > 0).length > 1 && (
                  <p className='mt-1 rounded-md bg-amber-50 p-2 text-xs text-amber-900'>Mehrere eigene Seiten teilen sich diese Suche. Das schwächt meist beide – eine Seite sollte klar zuständig sein.</p>
                )}
              </div>
            </section>
          ) : (
            <p className='rounded-lg bg-slate-50 p-3 text-sm text-slate-600'>Google hat euch für dieses Keyword im ausgewerteten Zeitraum nicht gezeigt.</p>
          )}

          <section className='space-y-2'>
            <div className='flex flex-wrap items-baseline justify-between gap-2'>
              <h3 className='text-base font-semibold text-slate-950'>Google-Ergebnisse (SERP)</h3>
              {serpRow && (
                <Link href={`/admin/${encodeURIComponent(userId)}/seo/${encodeURIComponent(serpRow.pageId)}`} className='text-sm font-semibold text-blue-700 hover:underline'>
                  Seite {serpRow.path} öffnen
                </Link>
              )}
            </div>
            {pageId ? (
              <SerpViewer pageId={pageId} />
            ) : (
              <p className='rounded-lg border border-dashed border-slate-300 p-4 text-sm text-slate-600'>
                Für dieses Keyword werden keine Google-Ergebnisse gespeichert. Abgefragt werden die Ziel-Keywords der Money Pages – wer es verfolgen will, setzt es bei der passenden Seite als Ziel-Keyword.
              </p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
