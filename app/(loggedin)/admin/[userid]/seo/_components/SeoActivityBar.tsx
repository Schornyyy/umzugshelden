"use client";

import { Progress } from "@/components/ui/progress";
import type { SeoCenterRun } from "@/types/seo/SeoCenter";
import { ArrowRight, LoaderCircle, Pause, Play } from "lucide-react";

/**
 * Laufende Analyse/Umsetzung – auf jedem Tab sichtbar, damit Aktionen aus Chancen, Keywords oder
 * Recherche nachvollziehbar bleiben.
 */
export default function SeoActivityBar({
  run,
  driving,
  busy,
  onPause,
  onResume,
  onDrive,
  onDetails,
}: {
  run: SeoCenterRun | null;
  driving: boolean;
  busy: string | null;
  onPause: () => void;
  onResume: () => void;
  onDrive: () => void;
  onDetails: () => void;
}) {
  if (!run) return null;
  const running = run.status === "running";
  const paused = run.status === "stopped" && run.cursor < run.total;
  if (!running && !paused) return null;
  const percent = run.total ? Math.round((run.cursor / run.total) * 100) : 0;
  const verb = run.mode === "apply" ? "verbessert" : "analysiert";
  const active = (run.active ?? []).map((entry) => entry.path);

  return (
    <div role='status' className={`rounded-xl border p-4 ${running ? "border-violet-200 bg-violet-50" : "border-amber-200 bg-amber-50"}`}>
      <div className='flex flex-wrap items-center gap-3'>
        {running ? <LoaderCircle className='h-5 w-5 animate-spin text-violet-700' /> : <Pause className='h-5 w-5 text-amber-700' />}
        <p className='font-semibold text-slate-950'>
          {running ? `${run.cursor} von ${run.total} Seiten ${verb}` : `Pausiert: ${run.cursor} von ${run.total} Seiten ${verb}`}
          <span className='ml-2 font-normal text-slate-600'>
            {run.stats.applied ? `${run.stats.applied} überarbeitet · ` : ""}
            {run.stats.failed ? `${run.stats.failed} fehlgeschlagen · ` : ""}
            {running && !driving ? "läuft im Hintergrund (alle 2 Minuten)" : running ? "wird in diesem Fenster abgearbeitet" : ""}
          </span>
        </p>
        <div className='ml-auto flex flex-wrap items-center gap-2'>
          {running && !driving && (
            <button type='button' onClick={onDrive} className='inline-flex items-center gap-1.5 rounded-md bg-violet-700 px-3 py-1.5 text-sm font-semibold text-white' title='Schneller: in diesem Fenster parallel abarbeiten'>
              <Play className='h-4 w-4' /> Hier beschleunigen
            </button>
          )}
          {running ? (
            <button type='button' disabled={busy !== null} onClick={onPause} className='inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 disabled:opacity-50'>
              <Pause className='h-4 w-4' /> Pausieren
            </button>
          ) : (
            <button type='button' disabled={busy !== null} onClick={onResume} className='inline-flex items-center gap-1.5 rounded-md bg-amber-600 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50'>
              <Play className='h-4 w-4' /> Fortsetzen
            </button>
          )}
          <button type='button' onClick={onDetails} className='inline-flex items-center gap-1 text-sm font-semibold text-blue-700 hover:underline'>
            Details <ArrowRight className='h-4 w-4' />
          </button>
        </div>
      </div>
      <Progress value={percent} className='mt-3 h-2' />
      {active.length > 0 && <p className='mt-2 truncate text-xs text-slate-600' title={active.join(", ")}>Gerade in Arbeit: {active.join(", ")}</p>}
    </div>
  );
}
