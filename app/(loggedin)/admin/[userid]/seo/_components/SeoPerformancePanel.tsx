"use client";

import TrendLineChart, { type TrendPoint } from "@/components/charts/TrendLineChart";
import type { SeoPerformance } from "@/types/seo/SeoCenter";
import { ArrowDown, ArrowUp, LoaderCircle, RefreshCw, Table2 } from "lucide-react";
import { useState } from "react";

const number = (value: number) => Math.round(value).toLocaleString("de-DE");
const decimal = (value: number) => value.toLocaleString("de-DE", { maximumFractionDigits: 1 });
const percent = (value: number) => `${(value * 100).toLocaleString("de-DE", { maximumFractionDigits: 1 })} %`;

/** Veränderung gegenüber den 30 Tagen davor; `lowerIsBetter` für die Position. */
function Change({ current, previous, lowerIsBetter = false, format }: { current: number | null; previous: number | null; lowerIsBetter?: boolean; format: (value: number) => string }) {
  if (current === null || previous === null || current === previous) {
    return <span className='text-xs text-slate-500'>{previous === null ? "kein Vorzeitraum" : "unverändert"}</span>;
  }
  const better = lowerIsBetter ? current < previous : current > previous;
  // Pfeil nach oben = besser (beim Platz heißt das: kleinere Zahl)
  const Icon = (lowerIsBetter ? better : current > previous) ? ArrowUp : ArrowDown;
  return (
    <span className={`inline-flex items-center gap-0.5 text-xs font-medium ${better ? "text-emerald-700" : "text-red-700"}`}>
      <Icon className='h-3 w-3' aria-hidden />
      {format(Math.abs(current - previous))} <span className='font-normal text-slate-500'>vs. Vorzeitraum</span>
    </span>
  );
}

function Metric({
  title,
  value,
  change,
  points,
  format,
  invert,
  domain,
}: {
  title: string;
  value: string;
  change: React.ReactNode;
  points: TrendPoint[];
  format: (value: number) => string;
  invert?: boolean;
  domain?: [number, number];
}) {
  return (
    <div className='rounded-lg border border-slate-200 p-4'>
      <p className='text-xs font-semibold uppercase tracking-wide text-slate-500'>{title}</p>
      <p className='mt-1 text-2xl font-bold text-slate-950'>{value}</p>
      {change}
      <div className='mt-3'>
        <TrendLineChart points={points} label={title} format={format} invert={invert} domain={domain} />
      </div>
    </div>
  );
}

export default function SeoPerformancePanel({
  performance,
  loading,
  onRefresh,
  title = "Fortschritt der letzten 30 Tage",
}: {
  performance: SeoPerformance | null;
  loading: boolean;
  onRefresh?: () => void;
  title?: string;
}) {
  const [showTable, setShowTable] = useState(false);
  const gsc = performance?.gsc;
  const platform = performance?.platform;
  const gscOk = gsc?.status === "ok" ? gsc : null;
  const range = performance ? `${new Date(performance.startDate).toLocaleDateString("de-DE")} – ${new Date(performance.endDate).toLocaleDateString("de-DE")}` : "";

  return (
    <section className='rounded-xl border border-slate-200 bg-white p-6 shadow-sm'>
      <div className='flex flex-wrap items-start justify-between gap-3'>
        <div>
          <h2 className='text-lg font-semibold text-slate-950'>{title}</h2>
          <p className='mt-1 text-sm text-slate-600'>
            Google-Daten aus der Search Console {range && `(${range})`} und der Plattform-Score aus den SEO-Analysen.
          </p>
        </div>
        <div className='flex gap-2'>
          <button type='button' onClick={() => setShowTable((value) => !value)} disabled={!performance} className='inline-flex items-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 disabled:opacity-50'>
            <Table2 className='h-4 w-4' /> {showTable ? "Diagramme" : "Tabelle"}
          </button>
          {onRefresh && (
            <button type='button' onClick={onRefresh} disabled={loading} className='inline-flex items-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 disabled:opacity-50'>
              {loading ? <LoaderCircle className='h-4 w-4 animate-spin' /> : <RefreshCw className='h-4 w-4' />} Aktualisieren
            </button>
          )}
        </div>
      </div>

      {!performance && loading && (
        <p className='mt-4 flex items-center gap-2 text-sm text-slate-600'><LoaderCircle className='h-4 w-4 animate-spin' /> Daten werden geladen …</p>
      )}

      {gsc && gsc.status !== "ok" && (
        <div role='status' className='mt-4 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900'>
          <p className='font-semibold'>{gsc.message}</p>
          {gsc.steps.length > 0 && (
            <ol className='mt-2 list-decimal space-y-1 pl-5'>
              {gsc.steps.map((step) => <li key={step}>{step}</li>)}
            </ol>
          )}
        </div>
      )}

      {performance && !showTable && (
        <div className='mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4'>
          {gscOk && (
            <>
              <Metric
                title='Klicks (Google)'
                value={number(gscOk.totals.clicks)}
                change={<Change current={gscOk.totals.clicks} previous={gscOk.previousTotals.clicks} format={number} />}
                points={gscOk.daily.map((day) => ({ date: day.date, value: day.clicks }))}
                format={number}
              />
              <Metric
                title='Impressionen (Google)'
                value={number(gscOk.totals.impressions)}
                change={<Change current={gscOk.totals.impressions} previous={gscOk.previousTotals.impressions} format={number} />}
                points={gscOk.daily.map((day) => ({ date: day.date, value: day.impressions }))}
                format={number}
              />
              <Metric
                title='Ø Position (Google)'
                value={gscOk.totals.position === null ? "–" : decimal(gscOk.totals.position)}
                change={<Change current={gscOk.totals.position} previous={gscOk.previousTotals.position} lowerIsBetter format={decimal} />}
                points={gscOk.daily.map((day) => ({ date: day.date, value: day.position }))}
                format={decimal}
                invert
              />
            </>
          )}
          {platform && (
            <Metric
              title='Plattform-Score'
              value={platform.current === null ? "–" : decimal(platform.current)}
              change={<Change current={platform.current} previous={platform.previous} format={decimal} />}
              points={platform.daily.map((day) => ({ date: day.date, value: day.score }))}
              format={decimal}
              domain={[0, 100]}
            />
          )}
        </div>
      )}

      {performance && showTable && (
        <div className='mt-5 max-h-96 overflow-auto'>
          <table className='w-full text-right text-sm'>
            <thead className='sticky top-0 bg-white text-xs uppercase text-slate-500'>
              <tr>
                <th className='py-2 text-left'>Tag</th>
                {gscOk && <><th className='py-2'>Klicks</th><th className='py-2'>Impressionen</th><th className='py-2'>CTR</th><th className='py-2'>Ø Position</th></>}
                <th className='py-2'>Plattform-Score</th>
                <th className='py-2'>analysierte Seiten</th>
              </tr>
            </thead>
            <tbody className='divide-y divide-slate-100'>
              {[...(platform?.daily ?? [])].reverse().map((day) => {
                const google = gscOk?.daily.find((entry) => entry.date === day.date);
                return (
                  <tr key={day.date}>
                    <td className='py-1.5 text-left'>{new Date(day.date).toLocaleDateString("de-DE")}</td>
                    {gscOk && (
                      <>
                        <td className='py-1.5'>{google ? number(google.clicks) : "–"}</td>
                        <td className='py-1.5'>{google ? number(google.impressions) : "–"}</td>
                        <td className='py-1.5'>{google?.impressions ? percent(google.ctr) : "–"}</td>
                        <td className='py-1.5'>{google?.position ? decimal(google.position) : "–"}</td>
                      </>
                    )}
                    <td className='py-1.5'>{day.score === null ? "–" : decimal(day.score)}</td>
                    <td className='py-1.5'>{day.audited}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
