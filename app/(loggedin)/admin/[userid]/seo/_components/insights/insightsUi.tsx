"use client";

import type { RankStatus } from "@/lib/seoInsights";
import type { InsightWeek, SeoInsights } from "@/types/seo/SeoInsights";
import { ArrowDown, ArrowUp } from "lucide-react";

/** Gewählte Woche und Vergleichswoche (Vorwoche oder vier Wochen davor). */
export type InsightSelection = { index: number; base: number; week: InsightWeek; baseWeek: InsightWeek | null; vs: 1 | 4 };

export const COMPARE_OPTIONS = [
  { value: 1, label: "mit der Vorwoche" },
  { value: 4, label: "mit 4 Wochen davor" },
] as const;

export function selectWeek(data: SeoInsights | null, key: string | null, vs: number): InsightSelection | null {
  if (!data?.weeks.length) return null;
  const found = data.weeks.findIndex((week) => week.key === key);
  const index = found < 0 ? data.weeks.length - 1 : found;
  const span: 1 | 4 = vs === 4 ? 4 : 1;
  const base = index - span;
  return { index, base, week: data.weeks[index], baseWeek: base >= 0 ? data.weeks[base] : null, vs: span };
}

const shortDay = (date: string) => `${date.slice(8, 10)}.${date.slice(5, 7)}.`;
/** „14.–20.12.2026“ */
export const weekRange = (week: InsightWeek) => `${shortDay(week.from)}–${shortDay(week.to)}${week.to.slice(0, 4)}`;
export const weekTitle = (week: InsightWeek) => `${week.label} (${weekRange(week)})${week.provisional ? ", vorläufig" : ""}`;
/** „zur KW 50“ – für Vergleichstexte. */
export const againstText = (selection: InsightSelection) => (selection.baseWeek ? `zur ${selection.baseWeek.label}` : "");

export const position = (value: number | null | undefined) => (value === null || value === undefined ? "–" : value.toLocaleString("de-DE", { maximumFractionDigits: 1 }));
export const number = (value: number) => Math.round(value).toLocaleString("de-DE");
export const decimal = (value: number) => value.toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Woche und Vergleich wählen – eine Zeile über allem, was davon abhängt. */
export function WeekPicker({ data, selection, onChange }: { data: SeoInsights; selection: InsightSelection; onChange: (week: string, vs: 1 | 4) => void }) {
  return (
    <div className='flex flex-wrap items-center gap-2 text-sm'>
      <label className='inline-flex items-center gap-2'>
        <span className='text-slate-600'>Woche</span>
        <select value={selection.week.key} onChange={(event) => onChange(event.target.value, selection.vs)} className='rounded-md border border-slate-300 bg-white px-2 py-1.5 font-medium text-slate-900'>
          {[...data.weeks].reverse().map((week) => (
            <option key={week.key} value={week.key}>
              {weekTitle(week)}
            </option>
          ))}
        </select>
      </label>
      <label className='inline-flex items-center gap-2'>
        <span className='text-slate-600'>vergleichen</span>
        <select value={selection.vs} onChange={(event) => onChange(selection.week.key, Number(event.target.value) === 4 ? 4 : 1)} className='rounded-md border border-slate-300 bg-white px-2 py-1.5 text-slate-900'>
          {COMPARE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
              {option.value === selection.vs && selection.baseWeek ? ` (${selection.baseWeek.label})` : ""}
            </option>
          ))}
        </select>
      </label>
      {selection.week.provisional && <span className='text-xs text-slate-500'>Google trägt die letzten Tage noch nach – Werte können sich leicht ändern.</span>}
    </div>
  );
}

/** Platzveränderung: Pfeil und Zahl (grün = besser), „neu“ oder „raus“. */
export function RankChange({ change, status }: { change: number | null; status: RankStatus }) {
  if (status === "neu") return <span className='rounded bg-blue-50 px-1.5 py-0.5 text-xs font-semibold text-blue-800'>neu</span>;
  if (status === "verloren") return <span className='rounded bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-600'>raus</span>;
  if (change === null || status === "ohne") return <span className='text-slate-400'>–</span>;
  if (Math.abs(change) < 0.1) return <span className='text-slate-500'>±0</span>;
  const better = change > 0;
  const Icon = better ? ArrowUp : ArrowDown;
  return (
    <span className={`inline-flex items-center gap-0.5 font-semibold tabular-nums ${better ? "text-emerald-700" : "text-red-700"}`} title={`${position(Math.abs(change))} ${Math.abs(change) === 1 ? "Platz" : "Plätze"} ${better ? "besser" : "schlechter"}`}>
      <Icon className='h-3.5 w-3.5' aria-hidden />
      {position(Math.abs(change))}
    </span>
  );
}

/** Veränderung einer Zahl als „+12 %“ bzw. „+3“ (grün = besser), mit Pfeil. */
export function Delta({ now, before, mode = "percent", lowerIsBetter = false, format = decimal }: { now: number | null; before: number | null; mode?: "percent" | "absolute"; lowerIsBetter?: boolean; format?: (value: number) => string }) {
  if (now === null || before === null) return <span className='text-slate-400'>–</span>;
  const delta = now - before;
  if (mode === "percent" && !before) return now ? <span className='text-xs font-semibold text-blue-800'>neu</span> : <span className='text-slate-400'>–</span>;
  const size = mode === "percent" ? Math.abs(delta / before) * 100 : Math.abs(delta);
  if (size < (mode === "percent" ? 1 : 0.05)) return <span className='text-slate-500'>±0</span>;
  const better = lowerIsBetter ? delta < 0 : delta > 0;
  const Icon = delta > 0 ? ArrowUp : ArrowDown;
  return (
    <span className={`inline-flex items-center gap-0.5 font-semibold tabular-nums ${better ? "text-emerald-700" : "text-red-700"}`}>
      <Icon className='h-3.5 w-3.5' aria-hidden />
      {mode === "percent" ? `${Math.round(size)} %` : format(size)}
    </span>
  );
}

/** Kleiner Positionsverlauf (oben = besser) der letzten Wochen; die gewählte Woche als Punkt. */
export function Sparkline({ values, highlight }: { values: Array<number | null>; highlight?: number }) {
  const width = 72;
  const height = 22;
  const present = values.filter((value): value is number => value !== null);
  if (!present.length) return <span className='text-xs text-slate-400'>–</span>;
  const min = Math.min(...present);
  const max = Math.max(...present);
  const span = max - min || 1;
  const x = (index: number) => 2 + (index / Math.max(1, values.length - 1)) * (width - 4);
  const y = (value: number) => 3 + ((value - min) / span) * (height - 6);
  let path = "";
  let open = false;
  values.forEach((value, index) => {
    if (value === null) {
      open = false;
      return;
    }
    path += `${open ? "L" : "M"}${x(index).toFixed(1)},${y(value).toFixed(1)}`;
    open = true;
  });
  const dot = highlight !== undefined ? values[highlight] : null;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden className='overflow-visible'>
      <path d={path} fill='none' className='stroke-slate-400' strokeWidth={1.5} strokeLinejoin='round' strokeLinecap='round' />
      {/* Einzelne Wochen ohne Nachbarn als Punkt, sonst wären sie unsichtbar */}
      {values.map((value, index) =>
        value !== null && values[index - 1] == null && values[index + 1] == null && index !== highlight ? <circle key={index} cx={x(index)} cy={y(value)} r={1.5} className='fill-slate-400' /> : null,
      )}
      {dot !== null && dot !== undefined && <circle cx={x(highlight!)} cy={y(dot)} r={3} className='fill-blue-600 stroke-white' strokeWidth={1.5} />}
    </svg>
  );
}

/** Erklärung der Sichtbarkeit – überall gleich formuliert. */
export const VISIBILITY_HELP =
  "Sichtbarkeit = Suchvolumen je Keyword × übliche Klickrate auf dem erreichten Platz, über alle Keywords addiert. Das entspricht ungefähr den Klicks pro Monat, die bei diesen Plätzen zu erwarten wären – wie der Sichtbarkeitsindex bei Sistrix, nur aus euren eigenen Search-Console-Daten. Ohne recherchiertes Suchvolumen zählen die Impressionen.";
