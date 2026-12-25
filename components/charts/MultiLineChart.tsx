"use client";

import { useState } from "react";
import { CHART_INK, labelStep, niceMax } from "./chartColors";
import { useChartWidth } from "./useChartWidth";
import type { ChartCategory } from "./StackedBarChart";

export type LineSeries = { key: string; label: string; color: string; values: Array<number | null> };

const HEIGHT = 220;
const PAD = { top: 12, right: 12, bottom: 22, left: 40 };

/**
 * Mehrere Linien (2px) mit Fadenkreuz: der Tooltip zeigt alle Serien an der Stelle, Legende oben,
 * Endpunkte mit Ring in Flächenfarbe, Tabelle zum Aufklappen. Lücken (null) unterbrechen die Linie.
 */
export default function MultiLineChart({
  categories,
  series,
  label,
  width: fallbackWidth = 640,
  highlight,
  format = (value) => value.toLocaleString("de-DE", { maximumFractionDigits: 1 }),
}: {
  categories: ChartCategory[];
  series: LineSeries[];
  label: string;
  width?: number;
  highlight?: number;
  format?: (value: number) => string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const { ref, width } = useChartWidth<HTMLDivElement>(fallbackWidth);
  const values = series.flatMap((entry) => entry.values.filter((value): value is number => value !== null));
  const max = niceMax(Math.max(0, ...values));
  const innerWidth = width - PAD.left - PAD.right;
  const innerHeight = HEIGHT - PAD.top - PAD.bottom;
  const x = (index: number) => PAD.left + (categories.length > 1 ? (index / (categories.length - 1)) * innerWidth : innerWidth / 2);
  const y = (value: number) => PAD.top + innerHeight - (value / max) * innerHeight;
  const step = labelStep(categories.length, innerWidth);

  if (!categories.length || !values.length) return <p className='flex h-40 items-center justify-center text-xs text-slate-500'>Noch keine Daten</p>;

  const pathOf = (entry: LineSeries) => {
    let path = "";
    let open = false;
    entry.values.forEach((value, index) => {
      if (value === null) {
        open = false;
        return;
      }
      path += `${open ? "L" : "M"}${x(index).toFixed(1)},${y(value).toFixed(1)}`;
      open = true;
    });
    return path;
  };
  const lastIndex = (entry: LineSeries) => entry.values.reduce<number>((last, value, index) => (value === null ? last : index), -1);
  const rows = hover === null ? [] : series.map((entry) => ({ entry, value: entry.values[hover] })).sort((left, right) => (right.value ?? -1) - (left.value ?? -1));

  return (
    <figure className='space-y-2'>
      <ul className='flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600' aria-label='Legende'>
        {series.map((entry) => (
          <li key={entry.key} className='inline-flex items-center gap-1.5'>
            <span className='h-0.5 w-3.5 rounded' style={{ background: entry.color }} aria-hidden />
            {entry.label}
          </li>
        ))}
      </ul>
      <div ref={ref} className='relative'>
        <svg
          viewBox={`0 0 ${width} ${HEIGHT}`}
          className='h-auto w-full touch-none'
          role='img'
          aria-label={label}
          tabIndex={0}
          onPointerLeave={() => setHover(null)}
          onBlur={() => setHover(null)}
          onKeyDown={(event) => {
            if (event.key === "ArrowRight") setHover((current) => Math.min(categories.length - 1, (current ?? -1) + 1));
            if (event.key === "ArrowLeft") setHover((current) => Math.max(0, (current ?? categories.length) - 1));
          }}
          onPointerMove={(event) => {
            const box = event.currentTarget.getBoundingClientRect();
            const relative = ((event.clientX - box.left) / box.width) * width;
            const ratio = (relative - PAD.left) / innerWidth;
            setHover(Math.max(0, Math.min(categories.length - 1, Math.round(ratio * (categories.length - 1)))));
          }}>
          {[0, max / 2, max].map((value) => (
            <g key={value}>
              <line x1={PAD.left} x2={width - PAD.right} y1={y(value)} y2={y(value)} stroke={value === 0 ? CHART_INK.axis : CHART_INK.grid} strokeWidth={1} />
              <text x={PAD.left - 6} y={y(value) + 3} textAnchor='end' className='fill-slate-500 text-[11px] tabular-nums'>
                {format(value)}
              </text>
            </g>
          ))}
          {highlight !== undefined && highlight >= 0 && <line x1={x(highlight)} x2={x(highlight)} y1={PAD.top} y2={PAD.top + innerHeight} className='stroke-blue-200' strokeWidth={6} strokeLinecap='round' />}
          {categories.map((category, index) =>
            index % step === (categories.length - 1) % step ? (
              <text key={category.key} x={x(index)} y={HEIGHT - 6} textAnchor={index === 0 ? "start" : index === categories.length - 1 ? "end" : "middle"} className={`text-[11px] ${highlight === index ? "fill-slate-900 font-semibold" : "fill-slate-500"}`}>
                {category.label}
              </text>
            ) : null,
          )}
          {series.map((entry) => (
            <path key={entry.key} d={pathOf(entry)} fill='none' stroke={entry.color} strokeWidth={2} strokeLinejoin='round' strokeLinecap='round' />
          ))}
          {/* Endpunkte (Ring in Flächenfarbe) */}
          {series.map((entry) => {
            const index = lastIndex(entry);
            if (index < 0) return null;
            return <circle key={entry.key} cx={x(index)} cy={y(entry.values[index]!)} r={4} fill={entry.color} stroke={CHART_INK.surface} strokeWidth={2} />;
          })}
          {hover !== null && (
            <g pointerEvents='none'>
              <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={PAD.top + innerHeight} stroke={CHART_INK.axis} strokeWidth={1} />
              {series.map((entry) =>
                entry.values[hover] === null ? null : (
                  <circle key={entry.key} cx={x(hover)} cy={y(entry.values[hover]!)} r={4} fill={entry.color} stroke={CHART_INK.surface} strokeWidth={2} />
                ),
              )}
            </g>
          )}
        </svg>
        {hover !== null && (
          <div
            className='pointer-events-none absolute top-0 z-10 min-w-40 -translate-x-1/2 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs shadow-md'
            style={{ left: `${Math.min(85, Math.max(15, (x(hover) / width) * 100))}%` }}>
            <p className='mb-1 text-slate-500'>{categories[hover].title ?? categories[hover].label}</p>
            {rows.map(({ entry, value }) => (
              <p key={entry.key} className='flex items-center gap-2'>
                <span className='h-0.5 w-3 rounded' style={{ background: entry.color }} aria-hidden />
                <span className='font-semibold tabular-nums text-slate-900'>{value === null ? "–" : format(value)}</span>
                <span className='text-slate-500'>{entry.label}</span>
              </p>
            ))}
          </div>
        )}
      </div>
      <details className='text-xs text-slate-600'>
        <summary className='cursor-pointer select-none text-slate-500 hover:text-slate-800'>Als Tabelle anzeigen</summary>
        <div className='mt-2 overflow-x-auto'>
          <table className='w-full text-left tabular-nums'>
            <thead className='text-slate-500'>
              <tr>
                <th className='py-1 pr-3 font-medium'>Woche</th>
                {series.map((entry) => <th key={entry.key} className='py-1 pr-3 font-medium'>{entry.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {categories.map((category, index) => (
                <tr key={category.key} className='border-t border-slate-100'>
                  <td className='py-1 pr-3'>{category.title ?? category.label}</td>
                  {series.map((entry) => <td key={entry.key} className='py-1 pr-3'>{entry.values[index] === null ? "–" : format(entry.values[index]!)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
