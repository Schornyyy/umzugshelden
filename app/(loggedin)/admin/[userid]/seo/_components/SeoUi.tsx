import type { ReactNode } from "react";

/** Kennzahl-Kachel des SEO-Centers. */
export function Tile({ label, value, hint, tone = "bg-slate-50 text-slate-900" }: { label: string; value: ReactNode; hint?: string; tone?: string }) {
  return (
    <div className={`rounded-lg p-4 ${tone}`}>
      <p className='text-xs opacity-80'>{label}</p>
      <p className='mt-1 text-2xl font-bold'>{value}</p>
      {hint && <p className='mt-1 text-xs opacity-70'>{hint}</p>}
    </div>
  );
}

/** Weiße Karte mit Überschrift. */
export function Card({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className='rounded-xl border border-slate-200 bg-white p-5'>
      <div className='flex items-start justify-between gap-3'>
        <h3 className='font-semibold text-slate-950'>{title}</h3>
        {action}
      </div>
      <div className='mt-3 text-sm text-slate-700'>{children}</div>
    </div>
  );
}

export const formatNumber = (value: number) => value.toLocaleString("de-DE");
export const formatDecimal = (value: number) => value.toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const formatPercent = (value: number) => `${(value * 100).toLocaleString("de-DE", { maximumFractionDigits: 1 })} %`;
