"use client";

import { useState } from "react";
import { CHART_INK, labelStep, niceMax } from "./chartColors";
import { useChartWidth } from "./useChartWidth";

export type ChartCategory = { key: string; label: string; title?: string };
export type StackedSeries = { key: string; label: string; color: string; values: number[] };

const HEIGHT = 200;
const PAD = { top: 10, right: 8, bottom: 22, left: 34 };
const MAX_BAR = 24;
const GAP = 2;
const RADIUS = 4;

/** Rechteck mit runden Ecken nur oben (Datenende), unten eckig (Grundlinie). */
function topRounded(x: number, y: number, width: number, height: number) {
  const radius = Math.min(RADIUS, width / 2, height);
  return `M${x},${y + height}V${y + radius}Q${x},${y} ${x + radius},${y}H${x + width - radius}Q${x + width},${y} ${x + width},${y + radius}V${y + height}Z`;
}

/**
 * Gestapelte Säulen (z. B. Ranking-Verteilung je Woche). Legende oben, Tooltip je Säule mit allen
 * Werten, Tabelle zum Aufklappen. `highlight` hebt eine Säule hervor, `onSelect` macht sie klickbar.
 */
export default function StackedBarChart({
  categories,
  series,
  label,
  width: fallbackWidth = 640,
  highlight,
  onSelect,
  format = (value) => value.toLocaleString("de-DE"),
}: {
  categories: ChartCategory[];
  series: StackedSeries[];
  label: string;
  width?: number;
  highlight?: number;
  onSelect?: (index: number) => void;
  format?: (value: number) => string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const { ref, width } = useChartWidth<HTMLDivElement>(fallbackWidth);
  const totals = categories.map((_, index) => series.reduce((sum, entry) => sum + (entry.values[index] ?? 0), 0));
  const max = niceMax(Math.max(0, ...totals));
  const innerWidth = width - PAD.left - PAD.right;
  const innerHeight = HEIGHT - PAD.top - PAD.bottom;
  const band = categories.length ? innerWidth / categories.length : innerWidth;
  const barWidth = Math.min(MAX_BAR, band * 0.62);
  const y = (value: number) => PAD.top + innerHeight - (value / max) * innerHeight;
  const step = labelStep(categories.length, innerWidth);
  const active = hover ?? null;

  if (!categories.length) return <p className='flex h-40 items-center justify-center text-xs text-slate-500'>Noch keine Daten</p>;

  return (
    <figure className='space-y-2'>
      <ul className='flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600' aria-label='Legende'>
        {[...series].reverse().map((entry) => (
          <li key={entry.key} className='inline-flex items-center gap-1.5'>
            <span className='h-2.5 w-2.5 rounded-sm' style={{ background: entry.color }} aria-hidden />
            {entry.label}
          </li>
        ))}
      </ul>
      <div ref={ref} className='relative'>
        <svg viewBox={`0 0 ${width} ${HEIGHT}`} className='h-auto w-full' role='img' aria-label={label} onPointerLeave={() => setHover(null)}>
          {[0, max / 2, max].map((value) => (
            <g key={value}>
              <line x1={PAD.left} x2={width - PAD.right} y1={y(value)} y2={y(value)} stroke={value === 0 ? CHART_INK.axis : CHART_INK.grid} strokeWidth={1} />
              <text x={PAD.left - 6} y={y(value) + 3} textAnchor='end' className='fill-slate-500 text-[11px] tabular-nums'>
                {format(value)}
              </text>
            </g>
          ))}
          {categories.map((category, index) => {
            const center = PAD.left + band * index + band / 2;
            const x = center - barWidth / 2;
            let cumulative = 0;
            const visible = series.map((entry) => entry.values[index] ?? 0);
            const topIndex = visible.reduce((last, value, position) => (value > 0 ? position : last), -1);
            return (
              <g key={category.key}>
                {(highlight === index || active === index) && (
                  <rect x={PAD.left + band * index + 1} y={PAD.top} width={band - 2} height={innerHeight} rx={4} className={highlight === index ? "fill-blue-50" : "fill-slate-100"} />
                )}
                {series.map((entry, position) => {
                  const value = visible[position];
                  if (value <= 0) return null;
                  const top = y(cumulative + value);
                  const bottom = y(cumulative);
                  cumulative += value;
                  // 2px Abstand in Flächenfarbe zum nächsten Segment
                  const height = Math.max(0, bottom - top - (position === topIndex ? 0 : GAP));
                  const offset = position === topIndex ? 0 : GAP;
                  return position === topIndex ? (
                    <path key={entry.key} d={topRounded(x, top, barWidth, height)} fill={entry.color} />
                  ) : (
                    <rect key={entry.key} x={x} y={top + offset} width={barWidth} height={height} fill={entry.color} />
                  );
                })}
                {index % step === (categories.length - 1) % step && (
                  <text x={center} y={HEIGHT - 6} textAnchor='middle' className={`text-[11px] ${highlight === index ? "fill-slate-900 font-semibold" : "fill-slate-500"}`}>
                    {category.label}
                  </text>
                )}
                {/* Trefferfläche: ganze Spalte, auch per Tastatur */}
                <rect
                  x={PAD.left + band * index}
                  y={PAD.top}
                  width={band}
                  height={innerHeight}
                  fill='transparent'
                  tabIndex={0}
                  role={onSelect ? "button" : undefined}
                  aria-label={`${category.title ?? category.label}: ${series.map((entry) => `${entry.label} ${format(entry.values[index] ?? 0)}`).join(", ")}`}
                  className={`outline-none ${onSelect ? "cursor-pointer" : ""}`}
                  onPointerEnter={() => setHover(index)}
                  onFocus={() => setHover(index)}
                  onBlur={() => setHover(null)}
                  onClick={() => onSelect?.(index)}
                  onKeyDown={(event) => {
                    if (onSelect && (event.key === "Enter" || event.key === " ")) {
                      event.preventDefault();
                      onSelect(index);
                    }
                  }}
                />
              </g>
            );
          })}
        </svg>
        {active !== null && (
          <div
            className='pointer-events-none absolute top-0 z-10 min-w-36 -translate-x-1/2 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs shadow-md'
            style={{ left: `${Math.min(88, Math.max(12, ((PAD.left + band * active + band / 2) / width) * 100))}%` }}>
            <p className='mb-1 text-slate-500'>{categories[active].title ?? categories[active].label}</p>
            {[...series].reverse().map((entry) => (
              <p key={entry.key} className='flex items-center gap-2'>
                <span className='h-0.5 w-3 rounded' style={{ background: entry.color }} aria-hidden />
                <span className='font-semibold tabular-nums text-slate-900'>{format(entry.values[active] ?? 0)}</span>
                <span className='text-slate-500'>{entry.label}</span>
              </p>
            ))}
            <p className='mt-1 border-t border-slate-100 pt-1 text-slate-500'>
              Gesamt <span className='font-semibold text-slate-900'>{format(totals[active])}</span>
            </p>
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
                {[...series].reverse().map((entry) => <th key={entry.key} className='py-1 pr-3 font-medium'>{entry.label}</th>)}
                <th className='py-1 font-medium'>Gesamt</th>
              </tr>
            </thead>
            <tbody>
              {categories.map((category, index) => (
                <tr key={category.key} className='border-t border-slate-100'>
                  <td className='py-1 pr-3'>{category.title ?? category.label}</td>
                  {[...series].reverse().map((entry) => <td key={entry.key} className='py-1 pr-3'>{format(entry.values[index] ?? 0)}</td>)}
                  <td className='py-1'>{format(totals[index])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
