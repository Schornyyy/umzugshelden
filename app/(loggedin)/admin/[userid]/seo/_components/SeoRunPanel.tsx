"use client";

import { Progress } from "@/components/ui/progress";
import { SEO_PAGE_TYPE_LABELS } from "@/lib/seoCenterLabels";
import type { SeoCenterRun, SeoPageType } from "@/types/seo/SeoCenter";
import { LoaderCircle, Map as MapIcon, Pause, Play, Search } from "lucide-react";
import { useState } from "react";

export default function SeoRunPanel({
  run,
  busy,
  driving,
  progress,
  pageCounts,
  onSync,
  onStart,
  onPause,
  onResume,
  onDrive,
}: {
  run: SeoCenterRun | null;
  busy: string | null;
  driving: boolean;
  progress: string;
  pageCounts: Partial<Record<SeoPageType | "all", number>>;
  onSync: () => void;
  onStart: (pageType: SeoPageType | "all", onlyUnaudited: boolean) => void;
  onPause: () => void;
  onResume: () => void;
  onDrive: () => void;
}) {
  const [pageType, setPageType] = useState<SeoPageType | "all">("stadt-service");
  const [onlyUnaudited, setOnlyUnaudited] = useState(true);
  const running = run?.status === "running";
  const percent = run?.total ? Math.round((run.cursor / run.total) * 100) : 0;
  const count = pageCounts[pageType] ?? 0;

  return (
    <section className='rounded-xl border border-slate-200 bg-white p-6 shadow-sm'>
      <div className='flex flex-wrap items-start justify-between gap-4'>
        <div className='max-w-2xl'>
          <h2 className='text-lg font-semibold text-slate-950'>Analyse & Umsetzung</h2>
          <p className='mt-1 text-sm text-slate-600'>
            Pro Seite: Google-Top-10 über DataForSEO aus Sicht der jeweiligen Stadt, eigene Position,
            vollständige Auswertung der Top 5 (Inhalte, Gliederung, Termanalyse) gegen unsere Seite, für Stadtseiten zusätzlich Google Maps –
            daraus erstellt die KI konkrete Verbesserungen. Kosten ca. 0,002 $ je Seite (+ KI).
            Zum automatischen Umsetzen unten in der Seitenliste Seiten auswählen.
          </p>
        </div>
        <button
          type='button'
          disabled={busy !== null}
          onClick={onSync}
          className='inline-flex items-center gap-2 rounded-md border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 disabled:opacity-50'>
          {busy === "sync" ? <LoaderCircle className='h-4 w-4 animate-spin' /> : <MapIcon className='h-4 w-4' />}
          Sitemap einlesen
        </button>
      </div>

      <div className='mt-5 flex flex-wrap items-end gap-3'>
        <label className='text-sm font-medium text-slate-800'>
          Seiten
          <select
            value={pageType}
            disabled={running}
            onChange={(event) => setPageType(event.target.value as SeoPageType | "all")}
            className='ml-2 rounded-md border border-slate-300 px-2 py-2'>
            <option value='all'>Alle ({pageCounts.all ?? 0})</option>
            {(Object.keys(SEO_PAGE_TYPE_LABELS) as SeoPageType[]).map((type) => (
              <option key={type} value={type}>{SEO_PAGE_TYPE_LABELS[type]} ({pageCounts[type] ?? 0})</option>
            ))}
          </select>
        </label>
        <label className='flex items-center gap-2 text-sm text-slate-700'>
          <input type='checkbox' checked={onlyUnaudited} disabled={running} onChange={(event) => setOnlyUnaudited(event.target.checked)} className='h-4 w-4' />
          nur noch nicht analysierte
        </label>
        {running ? (
          <>
            {!driving && (
              <button type='button' onClick={onDrive} className='inline-flex items-center gap-2 rounded-md border border-blue-300 px-4 py-2.5 text-sm font-semibold text-blue-800'>
                <Play className='h-4 w-4' /> Hier weiterarbeiten
              </button>
            )}
            <button type='button' disabled={busy !== null} onClick={onPause} className='inline-flex items-center gap-2 rounded-md border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 disabled:opacity-50'>
              <Pause className='h-4 w-4' /> Pausieren
            </button>
          </>
        ) : (
          <>
            {run?.status === "stopped" && (
              <button type='button' disabled={busy !== null} onClick={onResume} className='inline-flex items-center gap-2 rounded-md border border-blue-300 px-4 py-2.5 text-sm font-semibold text-blue-800 disabled:opacity-50'>
                <Play className='h-4 w-4' /> Fortsetzen
              </button>
            )}
            <button
              type='button'
              disabled={busy !== null || count === 0}
              onClick={() => {
                if (window.confirm(`Analyse für bis zu ${count} Seiten starten? (ca. ${(count * 0.002).toFixed(2)} $ DataForSEO + KI)`)) onStart(pageType, onlyUnaudited);
              }}
              className='inline-flex items-center gap-2 rounded-md bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50'>
              {busy === "start" ? <LoaderCircle className='h-4 w-4 animate-spin' /> : <Search className='h-4 w-4' />}
              Analyse starten
            </button>
          </>
        )}
      </div>

      {run && (
        <div className='mt-5 space-y-2'>
          <Progress value={percent} />
          <p className='flex flex-wrap items-center gap-x-2 text-sm text-slate-600'>
            {driving && <LoaderCircle className='h-4 w-4 animate-spin text-blue-700' />}
            <span className='font-semibold text-slate-800'>{run.mode === "apply" ? "KI-Umsetzung" : "Analyse"}:</span>
            {run.cursor}/{run.total} Seiten ·{" "}
            {run.mode === "apply" ? `${run.stats.applied} umgesetzt · ${run.stats.skipped} übersprungen` : `${run.stats.audited} analysiert`} · {run.stats.failed} Fehler
            {run.status === "stopped" && " · pausiert"}
            {run.status === "completed" && " · abgeschlossen"}
            {running && !driving && " · läuft im Hintergrund (Cron)"}
          </p>
          {running && run.cursor > 0 && run.cursor < run.total && (
            <p className='text-xs text-slate-600'>
              Restzeit ca. {Math.max(1, Math.round((((Date.now() - run.startedAt) / run.cursor) * (run.total - run.cursor)) / 60_000))} Min.
              {run.active.length > 0 && ` · ${run.active.length} Seiten gleichzeitig in Arbeit`}
            </p>
          )}
          {running && run.active.length > 0 && (
            <p className='truncate text-xs text-slate-500'>
              In Arbeit: {run.active.slice(0, 6).map((item) => item.path).join(", ")}
              {run.active.length > 6 && ` … (+${run.active.length - 6})`}
            </p>
          )}
          {progress && <p className='text-xs text-slate-500'>{progress}</p>}
          {run.mode === "apply" && run.results.some((result) => result.status === "applied") && (
            <ul className='space-y-0.5 text-xs text-emerald-800'>
              {run.results.filter((result) => result.status === "applied").slice(0, 8).map((result) => (
                <li key={`${result.pageId}-${result.finishedAt}`}>✓ {result.path}: {result.detail}</li>
              ))}
            </ul>
          )}
          {run.results.some((result) => result.status === "failed") && (
            <ul className='text-xs text-red-700'>
              {run.results.filter((result) => result.status === "failed").slice(0, 5).map((result) => (
                <li key={`${result.pageId}-${result.finishedAt}`}>{result.path}: {result.error}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
