"use client";

import { auditSeoPageNow, checkSeoPageRankAction, getSeoPageDetail, getSeoPagePerformanceAction } from "@/actions/seoCenterActions";
import { getAdminIdToken } from "@/lib/adminIdToken";
import { rankLabel, scoreTone, SEO_PAGE_TYPE_LABELS, seoPageName } from "@/lib/seoCenterLabels";
import type { SeoCenterAudit, SeoCenterPage, SeoPerformance } from "@/types/seo/SeoCenter";
import { ArrowLeft, ExternalLink, Gauge, LoaderCircle, RefreshCw, Wrench } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import SeoPageHistory from "../_components/history/SeoPageHistory";
import SeoPerformancePanel from "../_components/SeoPerformancePanel";
import { SEO_OWNER_ID } from "../_components/useSeoCenter";
import SeoApplyPanel from "./_components/SeoApplyPanel";
import SeoAuditDetails from "./_components/SeoAuditDetails";
import SeoDiagnosisPanel from "./_components/SeoDiagnosisPanel";

/** Verlauf des SERP-Tests als kleine Linie (Platz 1 oben, „nicht in Top 10“ unten). */
function RankHistory({ page }: { page: SeoCenterPage }) {
  const points = page.rankHistory.slice(-20);
  if (points.length < 2) return null;
  const width = 220;
  const height = 48;
  const y = (rank: number | null) => ((Math.min(rank ?? 11, 11) - 1) / 10) * (height - 6) + 3;
  const path = points.map((point, index) => `${index ? "L" : "M"}${(index / (points.length - 1)) * width},${y(point.rank)}`).join(" ");
  return (
    <figure>
      <svg width={width} height={height} className='overflow-visible' role='img' aria-label='Verlauf des SERP-Tests'>
        <path d={path} fill='none' stroke='currentColor' strokeWidth={2} className='text-blue-600' />
      </svg>
      <figcaption className='text-xs text-slate-500'>letzte {points.length} Prüfungen</figcaption>
    </figure>
  );
}

export default function SeoPageDetailPage() {
  const { userid, pageId } = useParams<{ userid: string; pageId: string }>();
  const ownerId = SEO_OWNER_ID;
  const [page, setPage] = useState<SeoCenterPage | null>(null);
  const [audit, setAudit] = useState<SeoCenterAudit | null>(null);
  const [auditing, setAuditing] = useState(false);
  const [rankChecking, setRankChecking] = useState(false);
  const [error, setError] = useState("");
  const [technical, setTechnical] = useState(false);
  const [performance, setPerformance] = useState<SeoPerformance | null>(null);
  const [performanceLoading, setPerformanceLoading] = useState(false);

  const loadPerformance = useCallback(async () => {
    setPerformanceLoading(true);
    try {
      const result = await getSeoPagePerformanceAction({ token: await getAdminIdToken(), ownerId, pageId });
      if (result.success) setPerformance(result.data);
    } finally {
      setPerformanceLoading(false);
    }
  }, [ownerId, pageId]);

  const load = useCallback(async () => {
    const result = await getSeoPageDetail({ token: await getAdminIdToken(), ownerId, pageId });
    if (result.success) {
      setPage(result.data.page);
      setAudit(result.data.audit);
    } else {
      setError(result.error);
    }
  }, [ownerId, pageId]);

  useEffect(() => {
    void load().catch((caught) => setError(String(caught)));
  }, [load]);

  // Live-Abfrage der Search Console nur, wenn die technischen Details geöffnet werden
  useEffect(() => {
    if (technical && !performance) void loadPerformance().catch(() => setPerformanceLoading(false));
  }, [loadPerformance, performance, technical]);

  async function runAudit() {
    setAuditing(true);
    setError("");
    const result = await auditSeoPageNow({ token: await getAdminIdToken(), ownerId, pageId });
    if (!result.success) setError(result.error);
    await load();
    if (technical) await loadPerformance();
    setAuditing(false);
  }

  async function checkRank() {
    setRankChecking(true);
    setError("");
    try {
      const result = await checkSeoPageRankAction({ token: await getAdminIdToken(), ownerId, pageId });
      if (!result.success) setError(result.error);
      await load();
    } finally {
      setRankChecking(false);
    }
  }

  if (!page) {
    return error ? (
      <p role='alert' className='rounded-lg bg-red-50 p-4 text-sm text-red-700'>{error}</p>
    ) : (
      <p className='flex items-center gap-2 text-slate-600'><LoaderCircle className='animate-spin' size={18} /> Wird geladen …</p>
    );
  }

  const auditButton = (
    <button type='button' disabled={auditing} onClick={() => void runAudit()} className='inline-flex h-9 items-center gap-2 rounded-md bg-blue-700 px-4 text-sm font-semibold text-white disabled:opacity-50'>
      {auditing ? <LoaderCircle className='h-4 w-4 animate-spin' /> : <RefreshCw className='h-4 w-4' />}
      {auditing ? "Vergleiche mit den Top 5 (ca. 20–40 s) …" : audit ? "Neu mit den Top 5 vergleichen" : "Jetzt mit den Top 5 vergleichen"}
    </button>
  );

  return (
    <main className='mx-auto w-full max-w-7xl space-y-5 pb-12'>
      <header className='flex flex-wrap items-start justify-between gap-4'>
        <div className='min-w-0'>
          <Link href={`/admin/${encodeURIComponent(userid)}/seo?tab=pages`} className='inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800'>
            <ArrowLeft size={14} /> SEO-Center
          </Link>
          <h1 className='mt-1 text-2xl font-bold text-slate-950'>{seoPageName(page)}</h1>
          <p className='mt-1 text-sm text-slate-600'>
            <a href={page.url} target='_blank' rel='noreferrer' className='inline-flex items-center gap-1 text-blue-700 hover:underline'>
              {page.path} <ExternalLink size={12} />
            </a>{" "}
            · {SEO_PAGE_TYPE_LABELS[page.pageType]} · Ziel-Keyword „{page.keyword || "–"}“ · gesucht aus {page.locationName}
          </p>
        </div>
        <a href={page.url} target='_blank' rel='noreferrer' className='inline-flex h-9 items-center gap-2 rounded-md border border-slate-300 px-3 text-sm font-medium text-slate-700'>
          Seite ansehen <ExternalLink size={14} />
        </a>
      </header>

      {error && <p role='alert' className='rounded-lg bg-red-50 p-3 text-sm text-red-700'>{error}</p>}

      <SeoPageHistory pageId={pageId} userId={userid} page={page} onChanged={() => void load()} />

      <section id='verbessern' className='scroll-mt-4 space-y-4'>
        <div className='flex flex-wrap items-end justify-between gap-3 border-t border-slate-200 pt-5'>
          <div>
            <h2 className='text-lg font-semibold text-slate-950'>Seite verbessern</h2>
            <p className='text-sm text-slate-600'>
              Vergleich mit den Top 5 bei Google: was fehlt, was besser werden muss – und Vorschläge zum Übernehmen. Jede Übernahme legt eine Sicherung an.
              {audit && ` Letzter Vergleich: ${new Date(audit.createdAt).toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short" })}.`}
            </p>
          </div>
          {auditButton}
        </div>
        {!page.editable && <p className='rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600'>Diese Seite liegt im Code und kann hier nicht automatisch geändert werden.</p>}
        {audit ? (
          <>
            {audit.diagnosis ? (
              <SeoDiagnosisPanel diagnosis={audit.diagnosis} />
            ) : (
              <p className='rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600'>Dieser Vergleich ist älter und hat noch keine Diagnose. „Neu mit den Top 5 vergleichen“ erstellt sie.</p>
            )}
            <SeoApplyPanel key={audit.id} ownerId={ownerId} page={page} audit={audit} onApplied={load} />
          </>
        ) : (
          <p className='rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-sm text-slate-600'>Diese Seite wurde noch nicht mit den Top 5 verglichen.</p>
        )}
      </section>

      <details className='group rounded-xl border border-slate-200 bg-white' onToggle={(event) => setTechnical(event.currentTarget.open)}>
        <summary className='flex cursor-pointer list-none items-center gap-2 p-4 font-semibold text-slate-800'>
          <Wrench className='h-4 w-4' /> Technische Details
          <span className='font-normal text-slate-500'>– SERP-Test, Score, Live-Werte der Search Console, vollständige Analyse</span>
        </summary>
        <div className='space-y-5 border-t border-slate-100 p-4'>
          <div className='flex flex-wrap items-center gap-6'>
            <div>
              <p className='text-xs text-slate-500' title='Einzelne Google-Suche aus Sicht des Ortes über DataForSEO – nur zur Kontrolle, maßgeblich ist die Search Console'>SERP-Test</p>
              <p className='text-2xl font-bold'>{rankLabel(page.rank)}</p>
            </div>
            <RankHistory page={page} />
            <div>
              <p className='text-xs text-slate-500' title='Vergleich mit den Top 5 (0–100)'>Score</p>
              <p className={`text-2xl font-bold ${scoreTone(page.score)}`}>{page.score ?? "–"}</p>
            </div>
            <button
              type='button'
              disabled={rankChecking}
              onClick={() => void checkRank()}
              title='Einzelne Google-Suche aus Sicht des Ortes (kostet wenige Cent)'
              className='inline-flex h-9 items-center gap-2 rounded-md border border-slate-300 px-3 text-sm font-medium text-slate-700 disabled:opacity-50'>
              {rankChecking ? <LoaderCircle className='h-4 w-4 animate-spin' /> : <Gauge className='h-4 w-4' />} SERP-Test jetzt
            </button>
          </div>
          {technical && <SeoPerformancePanel performance={performance} loading={performanceLoading} onRefresh={() => void loadPerformance()} title='Live aus der Search Console – letzte 30 Tage' />}
          {audit && (
            <>
              <p className='text-xs text-slate-500'>Analyse vom {new Date(audit.createdAt).toLocaleString("de-DE")} · Kosten {audit.costUsd.toFixed(3)} $</p>
              <SeoAuditDetails audit={audit} />
            </>
          )}
        </div>
      </details>
    </main>
  );
}
