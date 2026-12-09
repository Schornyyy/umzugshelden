"use client";

import type { SeoSiteSummary } from "@/types/seo/SeoCenter";
import { Brain, LoaderCircle, RefreshCw } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import SeoMapsVisibility from "./SeoMapsVisibility";

function Tile({ label, value, hint, tone = "bg-slate-50 text-slate-900" }: { label: string; value: ReactNode; hint?: string; tone?: string }) {
  return (
    <div className={`rounded-lg p-4 ${tone}`}>
      <p className='text-xs opacity-80'>{label}</p>
      <p className='mt-1 text-2xl font-bold'>{value}</p>
      {hint && <p className='mt-1 text-xs opacity-70'>{hint}</p>}
    </div>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className='rounded-xl border border-slate-200 bg-white p-5'>
      <h3 className='font-semibold text-slate-950'>{title}</h3>
      <div className='mt-3 text-sm text-slate-700'>{children}</div>
    </div>
  );
}

export default function SeoSummaryPanel({
  summary,
  userId,
  busy,
  onRefresh,
}: {
  summary: SeoSiteSummary | null;
  userId: string;
  busy: boolean;
  onRefresh: () => void;
}) {
  return (
    <section className='space-y-4'>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <div>
          <h2 className='text-xl font-semibold text-slate-950'>Gesamtanalyse</h2>
          <p className='text-sm text-slate-500'>
            {summary ? `Stand: ${new Date(summary.generatedAt).toLocaleString("de-DE")}` : "Noch nicht erstellt."}
          </p>
        </div>
        <button
          type='button'
          disabled={busy}
          onClick={onRefresh}
          className='inline-flex items-center gap-2 rounded-md bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50'>
          {busy ? <LoaderCircle className='h-4 w-4 animate-spin' /> : <RefreshCw className='h-4 w-4' />}
          Gesamtanalyse aktualisieren
        </button>
      </div>

      {summary && (
        <>
          <div className='grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6'>
            <Tile label='Seiten / analysiert' value={`${summary.audited}/${summary.pages}`} />
            <Tile label='Ø SEO-Score' value={summary.averageScore ?? "–"} tone='bg-blue-50 text-blue-900' />
            <Tile label='Top 3' value={summary.rankDistribution.top3} tone='bg-emerald-50 text-emerald-800' />
            <Tile label='Platz 4–10' value={summary.rankDistribution.top10} hint='Quick Wins' tone='bg-amber-50 text-amber-800' />
            <Tile label='Nicht in Top 10' value={summary.rankDistribution.notRanked} tone='bg-red-50 text-red-800' />
            <Tile
              label='Google Maps sichtbar'
              value={`${summary.mapsVisibility.visible}/${summary.mapsVisibility.checked}`}
              hint={summary.mapsVisibility.avgOwnRating ? `${summary.mapsVisibility.avgOwnRating}★ · ${summary.mapsVisibility.ownReviews} Bewertungen` : undefined}
            />
          </div>

          <div className='rounded-xl border border-violet-200 bg-violet-50 p-5'>
            <h3 className='flex items-center gap-2 font-semibold text-violet-950'><Brain className='h-5 w-5' /> KI-Einschätzung</h3>
            <p className='mt-2 text-sm leading-6 text-violet-950'>{summary.aiSummary}</p>
            {summary.priorities.length > 0 && (
              <ol className='mt-3 list-decimal space-y-1 pl-5 text-sm text-violet-950'>
                {summary.priorities.map((priority) => <li key={priority}>{priority}</li>)}
              </ol>
            )}
          </div>

          <SeoMapsVisibility maps={summary.mapsVisibility} userId={userId} />

          <div className='grid gap-4 lg:grid-cols-2'>
            <Card title='Quick Wins (Platz 4–10)'>
              {summary.quickWins.length ? (
                <ul className='space-y-1'>
                  {summary.quickWins.map((win) => (
                    <li key={win.pageId} className='flex justify-between gap-3'>
                      <Link href={`/admin/${encodeURIComponent(userId)}/seo/${win.pageId}`} className='truncate text-blue-700 hover:underline'>
                        {win.keyword}
                      </Link>
                      <span className='shrink-0 font-semibold'>#{win.rank}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className='text-slate-500'>Keine Seiten auf Platz 4–10.</p>}
            </Card>
            <Card title='Konkurrenz-Radar (häufigste Domains in den Top 10)'>
              <ul className='space-y-1'>
                {summary.competitorDomains.map((competitor) => (
                  <li key={competitor.domain} className='flex justify-between gap-3'>
                    <span className='truncate'>{competitor.domain}</span>
                    <span className='shrink-0 text-slate-500'>{competitor.appearances}× · bester Platz #{competitor.bestRank}</span>
                  </li>
                ))}
              </ul>
            </Card>
            <Card title='Häufigste offene Probleme'>
              <ul className='space-y-1'>
                {summary.topIssues.map((issue) => (
                  <li key={issue.area} className='flex justify-between gap-3'>
                    <span>{issue.area}</span>
                    <span className='text-slate-500'>{issue.count} Seiten</span>
                  </li>
                ))}
              </ul>
            </Card>
            <Card title='Kannibalisierung'>
              {summary.cannibalization.length ? (
                <ul className='space-y-2'>
                  {summary.cannibalization.map((entry) => (
                    <li key={`${entry.keyword}-${entry.paths.join()}`}>
                      <p className='font-medium'>{entry.keyword}</p>
                      <p className='text-xs text-slate-500'>{entry.paths.join(" · ")}</p>
                    </li>
                  ))}
                </ul>
              ) : <p className='text-slate-500'>Keine Konflikte gefunden.</p>}
            </Card>
          </div>
        </>
      )}
    </section>
  );
}
