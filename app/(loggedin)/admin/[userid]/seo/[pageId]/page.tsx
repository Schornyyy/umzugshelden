"use client";

import { auditSeoPageNow, checkSeoPageRankAction, getSeoPageDetail, getSeoPagePerformanceAction } from "@/actions/seoCenterActions";
import { getAdminIdToken } from "@/lib/adminIdToken";
import { rankLabel, scoreTone, SEO_PAGE_TYPE_LABELS } from "@/lib/seoCenterLabels";
import { googlePosition } from "@/lib/seoPageDiagnosis";
import type { SeoCenterAudit, SeoCenterPage, SeoPerformance } from "@/types/seo/SeoCenter";
import { ArrowLeft, ExternalLink, Gauge, LoaderCircle, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import SeoPerformancePanel from "../_components/SeoPerformancePanel";
import { SEO_OWNER_ID } from "../_components/useSeoCenter";
import SeoApplyPanel from "./_components/SeoApplyPanel";
import SeoAuditDetails from "./_components/SeoAuditDetails";
import SeoDiagnosisPanel from "./_components/SeoDiagnosisPanel";

/** Positionsverlauf als kleine Linie (Platz 1 oben, „nicht in Top 10“ unten). */
function RankHistory({ page }: { page: SeoCenterPage }) {
  const points = page.rankHistory.slice(-20);
  if (points.length < 2) return null;
  const width = 220;
  const height = 48;
  const y = (rank: number | null) => ((Math.min(rank ?? 11, 11) - 1) / 10) * (height - 6) + 3;
  const path = points.map((point, index) => `${index ? "L" : "M"}${(index / (points.length - 1)) * width},${y(point.rank)}`).join(" ");
  return (
    <figure>
      <svg width={width} height={height} className='overflow-visible' role='img' aria-label='Positionsverlauf'>
        <path d={path} fill='none' stroke='currentColor' strokeWidth={2} className='text-blue-600' />
      </svg>
      <figcaption className='text-xs text-slate-500'>SERP-Test: letzte {points.length} Prüfungen</figcaption>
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
  const [performance, setPerformance] = useState<SeoPerformance | null>(null);
  const [performanceLoading, setPerformanceLoading] = useState(true);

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
    void loadPerformance().catch(() => setPerformanceLoading(false));
  }, [load, loadPerformance]);

  async function runAudit() {
    setAuditing(true);
    setError("");
    const result = await auditSeoPageNow({ token: await getAdminIdToken(), ownerId, pageId });
    if (!result.success) setError(result.error);
    await Promise.all([load(), loadPerformance()]);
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
    return error
      ? <p role='alert' className='rounded-lg bg-red-50 p-4 text-sm text-red-700'>{error}</p>
      : <p className='flex items-center gap-2 text-slate-600'><LoaderCircle className='animate-spin' size={18} /> Wird geladen …</p>;
  }

  const position = googlePosition(page);

  return (
    <main className='mx-auto w-full max-w-7xl space-y-5 pb-12'>
      <header className='flex flex-wrap items-start justify-between gap-4'>
        <div className='min-w-0'>
          <Link href={`/admin/${encodeURIComponent(userid)}/seo`} className='inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800'>
            <ArrowLeft size={14} /> SEO-Center
          </Link>
          <h1 className='mt-1 break-all text-2xl font-bold text-slate-950'>{page.path}</h1>
          <p className='mt-1 text-sm text-slate-600'>
            {SEO_PAGE_TYPE_LABELS[page.pageType]} · Keyword <strong>„{page.keyword}“</strong> · gesucht aus {page.locationName}
          </p>
        </div>
        <div className='flex flex-wrap items-center gap-4'>
          <div className='text-center'>
            <p className='text-xs text-slate-500'>{position.source === "serp" ? "Platz (SERP-Test)" : "Ø Platz (Search Console)"}</p>
            <p className='text-2xl font-bold'>{rankLabel(position.value)}</p>
          </div>
          <div className='text-center'>
            <p className='text-xs text-slate-500'>Score</p>
            <p className={`text-2xl font-bold ${scoreTone(page.score)}`}>{page.score ?? "–"}</p>
          </div>
          <RankHistory page={page} />
          <button
            type='button'
            disabled={rankChecking}
            onClick={() => void checkRank()}
            title='Einzelne Google-Suche aus Sicht des Ortes – maßgeblich ist die Search Console'
            className='inline-flex h-9 items-center gap-2 rounded-md border border-slate-300 px-3 text-sm font-medium text-slate-700 disabled:opacity-50'>
            {rankChecking ? <LoaderCircle className='h-4 w-4 animate-spin' /> : <Gauge className='h-4 w-4' />} SERP-Test
          </button>
          <a href={page.url} target='_blank' rel='noreferrer' className='inline-flex h-9 items-center gap-2 rounded-md border border-slate-300 px-3 text-sm font-medium text-slate-700'>
            Seite <ExternalLink size={14} />
          </a>
          <button
            type='button'
            disabled={auditing}
            onClick={() => void runAudit()}
            className='inline-flex h-9 items-center gap-2 rounded-md bg-blue-700 px-4 text-sm font-semibold text-white disabled:opacity-50'>
            {auditing ? <LoaderCircle className='h-4 w-4 animate-spin' /> : <RefreshCw className='h-4 w-4' />}
            {auditing ? "Analysiere (ca. 20–40 s) …" : audit ? "Neu analysieren" : "Jetzt analysieren"}
          </button>
        </div>
      </header>

      {error && <p role='alert' className='rounded-lg bg-red-50 p-3 text-sm text-red-700'>{error}</p>}

      <SeoPerformancePanel performance={performance} loading={performanceLoading} onRefresh={() => void loadPerformance()} title='Diese Seite – letzte 30 Tage' />

      {audit ? (
        <>
          <p className='text-xs text-slate-500'>Analyse vom {new Date(audit.createdAt).toLocaleString("de-DE")} · Kosten {audit.costUsd.toFixed(3)} $</p>
          {audit.diagnosis ? (
            <SeoDiagnosisPanel diagnosis={audit.diagnosis} />
          ) : (
            <p className='rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600'>Diese Analyse ist älter. „Neu analysieren“ zeigt die Diagnose aus Search Console und Top 5.</p>
          )}
          <SeoApplyPanel key={audit.id} ownerId={ownerId} page={page} audit={audit} onApplied={load} />
          <SeoAuditDetails audit={audit} />
        </>
      ) : (
        <p className='rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-sm text-slate-600'>
          Diese Seite wurde noch nicht analysiert.
        </p>
      )}
    </main>
  );
}
