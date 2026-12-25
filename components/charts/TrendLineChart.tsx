"use client";

import { useId, useMemo, useState } from "react";

export type TrendPoint = { date: string; value: number | null };
/** Senkrechte Markierung an einem Tag (Nummer verweist auf die Liste darunter). */
export type TrendMarker = { date: string; label: string; title: string };

const WIDTH = 320;
const HEIGHT = 120;
const PAD = { top: 10, right: 8, bottom: 20, left: 36 };

function shortDate(date: string) {
  const [, month, day] = date.split("-");
  return `${day}.${month}.`;
}

/**
 * Schlichte Zeitreihe (eine Linie, 2px) mit Fadenkreuz-Tooltip.
 * `invert` dreht die y-Achse um (z. B. Google-Position: 1 = oben).
 * Tage ohne Wert unterbrechen die Linie statt sie auf 0 fallen zu lassen.
 */
export default function TrendLineChart({
  points,
  label,
  format = (value) => value.toLocaleString("de-DE"),
  invert = false,
  domain,
  markers = [],
  width = WIDTH,
  formatDate = shortDate,
}: {
  points: TrendPoint[];
  label: string;
  format?: (value: number) => string;
  invert?: boolean;
  /** Feste Skala, z. B. [0, 100] für Scores. */
  domain?: [number, number];
  markers?: TrendMarker[];
  /** Zeichenbreite; breitere Diagramme bekommen mehr, damit die Schrift nicht mitwächst. */
  width?: number;
  /** Beschriftung eines Punktes, z. B. „KW 51“ statt Datum. */
  formatDate?: (date: string) => string;
}) {
  const clipId = useId();
  const [hover, setHover] = useState<number | null>(null);
  const values = points.flatMap((point) => (point.value === null ? [] : [point.value]));

  const geometry = useMemo(() => {
    let [min, max] = domain ?? [Math.min(...values, invert ? Infinity : 0), Math.max(...values)];
    if (!values.length) [min, max] = [0, 1];
    if (min === max) [min, max] = !invert && min === 0 ? [0, 1] : [min - 1, max + 1];
    const innerWidth = width - PAD.left - PAD.right;
    const innerHeight = HEIGHT - PAD.top - PAD.bottom;
    const x = (index: number) => PAD.left + (points.length > 1 ? (index / (points.length - 1)) * innerWidth : innerWidth / 2);
    const y = (value: number) => {
      const ratio = (value - min) / (max - min);
      return PAD.top + (invert ? ratio : 1 - ratio) * innerHeight;
    };
    let path = "";
    let open = false;
    points.forEach((point, index) => {
      if (point.value === null) {
        open = false;
        return;
      }
      path += `${open ? "L" : "M"}${x(index).toFixed(1)},${y(point.value).toFixed(1)}`;
      open = true;
    });
    return { min, max, x, y, path };
  }, [domain, invert, points, values, width]);

  if (!values.length) {
    return <p className='flex h-[120px] items-center justify-center text-xs text-slate-500'>Noch keine Daten im Zeitraum</p>;
  }

  const active = hover === null ? null : points[hover];
  const top = invert ? geometry.min : geometry.max;
  const bottom = invert ? geometry.max : geometry.min;

  return (
    <div className='relative'>
      <svg
        viewBox={`0 0 ${width} ${HEIGHT}`}
        className='h-auto w-full touch-none'
        role='img'
        aria-label={`${label}: Verlauf vom ${formatDate(points[0].date)} bis ${formatDate(points.at(-1)!.date)}`}
        onPointerLeave={() => setHover(null)}
        onPointerMove={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          const relative = ((event.clientX - box.left) / box.width) * width;
          const ratio = (relative - PAD.left) / (width - PAD.left - PAD.right);
          setHover(Math.max(0, Math.min(points.length - 1, Math.round(ratio * (points.length - 1)))));
        }}>
        <clipPath id={clipId}>
          <rect x={PAD.left - 4} y={0} width={width} height={HEIGHT - PAD.bottom + 4} />
        </clipPath>
        {/* Achsen bewusst zurückhaltend: nur obere/untere Hilfslinie */}
        {[top, bottom].map((value) => (
          <g key={value}>
            <line x1={PAD.left} x2={width - PAD.right} y1={geometry.y(value)} y2={geometry.y(value)} className='stroke-slate-200' strokeWidth={1} />
            <text x={PAD.left - 6} y={geometry.y(value) + 3} textAnchor='end' className='fill-slate-500 text-[9px]'>
              {format(value)}
            </text>
          </g>
        ))}
        <text x={PAD.left} y={HEIGHT - 4} className='fill-slate-500 text-[9px]'>{formatDate(points[0].date)}</text>
        <text x={width - PAD.right} y={HEIGHT - 4} textAnchor='end' className='fill-slate-500 text-[9px]'>{formatDate(points.at(-1)!.date)}</text>
        {markers.map((marker) => {
          const index = points.findIndex((point) => point.date >= marker.date);
          if (index < 0 || marker.date < points[0].date) return null;
          return (
            <g key={`${marker.date}-${marker.label}`}>
              <title>{marker.title}</title>
              <line x1={geometry.x(index)} x2={geometry.x(index)} y1={PAD.top} y2={HEIGHT - PAD.bottom} className='stroke-slate-400' strokeWidth={1} />
              <text x={geometry.x(index)} y={PAD.top - 2} textAnchor='middle' className='fill-slate-700 text-[8px] font-semibold'>
                {marker.label}
              </text>
            </g>
          );
        })}
        <path d={geometry.path} fill='none' className='stroke-blue-600' strokeWidth={2} strokeLinejoin='round' strokeLinecap='round' clipPath={`url(#${clipId})`} />
        {/* Werte ohne Nachbarn als Punkt – eine Linie braucht zwei */}
        {points.map((point, index) =>
          point.value !== null && points[index - 1]?.value == null && points[index + 1]?.value == null ? (
            <circle key={point.date} cx={geometry.x(index)} cy={geometry.y(point.value)} r={3} className='fill-blue-600' />
          ) : null,
        )}
        {active && (
          <g pointerEvents='none'>
            <line x1={geometry.x(hover!)} x2={geometry.x(hover!)} y1={PAD.top} y2={HEIGHT - PAD.bottom} className='stroke-slate-400' strokeWidth={1} strokeDasharray='2 2' />
            {active.value !== null && (
              <circle cx={geometry.x(hover!)} cy={geometry.y(active.value)} r={4} className='fill-blue-600 stroke-white' strokeWidth={2} />
            )}
          </g>
        )}
      </svg>
      {active && (
        <div
          className='pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs shadow-md'
          style={{ left: `${(geometry.x(hover!) / width) * 100}%` }}>
          <span className='block text-slate-500'>{formatDate(active.date)}</span>
          <span className='font-semibold text-slate-900'>{active.value === null ? "keine Daten" : format(active.value)}</span>
        </div>
      )}
    </div>
  );
}
