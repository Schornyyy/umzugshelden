import { isMoneyPage } from "@/lib/seoIntent";
import type { SeoCenterPage, SeoCenterRun } from "@/types/seo/SeoCenter";
import { ArrowDown, ArrowUp, Check, ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

/** Kennzahl-Kachel des SEO-Centers. */
export function Tile({ label, value, hint, tone = "bg-slate-50 text-slate-900" }: { label: string; value: ReactNode; hint?: ReactNode; tone?: string }) {
  return (
    <div className={`rounded-lg p-4 ${tone}`}>
      <p className='text-xs opacity-80'>{label}</p>
      <p className='mt-1 text-2xl font-bold'>{value}</p>
      {hint && <div className={`mt-1 text-xs ${typeof hint === "string" ? "opacity-70" : ""}`}>{hint}</div>}
    </div>
  );
}

/**
 * Veränderung zum Vorzeitraum: Pfeil und Prozent (Platz: Plätze), grün = besser, rot = schlechter.
 * `lowerIsBetter` für den Google-Platz.
 */
export function Trend({
  current,
  previous,
  lowerIsBetter = false,
  unit = "percent",
  against = "zu den 28 Tagen davor",
}: {
  current: number | null;
  previous: number | null;
  lowerIsBetter?: boolean;
  unit?: "percent" | "places";
  against?: string;
}) {
  if (current === null || previous === null || !previous) return <span className='text-slate-500'>kein Vergleich möglich</span>;
  const delta = current - previous;
  const size = unit === "places" ? Math.abs(delta) : Math.abs(delta / previous) * 100;
  if (size < (unit === "places" ? 0.1 : 1)) return <span className='text-slate-500'>unverändert {against}</span>;
  const better = lowerIsBetter ? delta < 0 : delta > 0;
  const text = unit === "places" ? `${size.toLocaleString("de-DE", { maximumFractionDigits: 1 })} ${size === 1 ? "Platz" : "Plätze"} ${better ? "besser" : "schlechter"}` : `${delta > 0 ? "+" : "−"}${Math.round(size)} %`;
  return (
    <span className={`font-medium ${better ? "text-emerald-700" : "text-red-700"}`}>
      {(lowerIsBetter ? better : delta > 0) ? <ArrowUp className='mr-0.5 inline h-3 w-3 align-[-2px]' aria-hidden /> : <ArrowDown className='mr-0.5 inline h-3 w-3 align-[-2px]' aria-hidden />}
      {text} <span className='font-normal text-slate-500'>{against}</span>
    </span>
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
/** Geschätzte Klicks: kleine Werte mit einer Nachkommastelle, große gerundet. */
export const formatClicks = (value: number) => (value < 10 ? value.toLocaleString("de-DE", { maximumFractionDigits: 1 }) : formatNumber(Math.round(value)));
export const formatEuro = (value: number) => `${formatNumber(Math.round(value))} €`;

/** Stand einer Seite in der laufenden Umsetzung (für Chancen, Keywords und Recherche). */
export function runStateOf(run: SeoCenterRun | null, requested: ReadonlySet<string>, pageId: string) {
  if (run?.active?.some((entry) => entry.pageId === pageId)) return { label: run.mode === "apply" ? "wird überarbeitet …" : "wird analysiert …", tone: "text-violet-700", done: false, title: undefined };
  const result = run?.mode === "apply" ? run.results.findLast((entry) => entry.pageId === pageId) : undefined;
  if (result?.status === "applied") return { label: "überarbeitet", tone: "text-emerald-700", done: true, title: result.detail };
  if (result?.status === "failed") return { label: "fehlgeschlagen", tone: "text-red-700", done: false, title: result.error };
  if (result) return { label: result.status === "skipped" ? "übersprungen" : "analysiert", tone: "text-slate-500", done: false, title: result.detail };
  if (requested.has(pageId) && run?.status === "running") return { label: "wartet", tone: "text-slate-500", done: false, title: undefined };
  return null;
}

/** Zeigt den Stand einer Seite in der Umsetzung (mit Link zur Analyse, wenn fertig). */
export function RunState({ run, requested, pageId, userId }: { run: SeoCenterRun | null; requested: ReadonlySet<string>; pageId: string; userId: string }) {
  const state = runStateOf(run, requested, pageId);
  if (!state) return null;
  return (
    <span className={`flex items-center gap-1 text-xs ${state.tone}`} title={state.title}>
      {state.done && <Check className='h-3 w-3' />}
      {state.done ? (
        <Link href={`/admin/${encodeURIComponent(userId)}/seo/${pageId}`} className='hover:underline'>{state.label}</Link>
      ) : (
        state.label
      )}
    </span>
  );
}

/** Rückfrage vor „Seiten verbessern“ (Seiten- und Keyword-Tab): Ablauf, Erfolgskontrolle, Kosten. */
export function applyConfirmText(pages: Array<Pick<SeoCenterPage, "path" | "pageType">>, forceAudit: boolean, reason?: string) {
  const count = pages.length;
  const money = pages.filter((page) => isMoneyPage(page)).length;
  return [
    count === 1 ? `„${pages[0].path}“ verbessern?` : `${count} Seiten verbessern?`,
    reason ?? "",
    "",
    `Je Seite: ${forceAudit ? "neue Wettbewerbsanalyse der Top 5" : "Wettbewerbsanalyse der Top 5 (falls keine oder älter als 30 Tage)"} inklusive der echten Suchanfragen aus der Search Console, neuer Title & Description, Umbau der Pagebuilder-Blöcke (überarbeiten, entfernen, neu), danach Kontroll-Analyse. Jeder Umbau lässt sich auf der Detailseite rückgängig machen.`,
    money ? `${money === count ? (count === 1 ? "Die Money Page kommt" : "Die Money Pages kommen") : `${money} Money Pages kommen`} in die Erfolgskontrolle (Bereich „Automatik & Einstellungen“).` : "",
    `Die Änderungen gehen direkt live. Kosten ca. ${(count * 2 * 0.002).toFixed(2)} $ DataForSEO + KI. Läuft schon eine Umsetzung, werden die Seiten angehängt; den Fortschritt zeigt die Leiste oben.`,
  ]
    .filter((line, index) => line || index === 2)
    .join("\n");
}

export const PAGE_SIZES = [25, 50, 100] as const;

/** Seitenwechsel unter Tabellen: Zurück/Weiter, „Seite x von y“ und Zeilen pro Seite. */
export function Pagination({
  page,
  pageSize,
  total,
  onPage,
  onPageSize,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPage: (page: number) => void;
  onPageSize: (size: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total ? (page - 1) * pageSize + 1 : 0;
  const to = Math.min(total, page * pageSize);
  const button = "inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-medium text-slate-700 disabled:opacity-40";
  return (
    <div className='flex flex-wrap items-center gap-3 text-sm text-slate-600'>
      <span>
        {from}–{to} von {formatNumber(total)}
      </span>
      <label className='inline-flex items-center gap-1.5'>
        Zeilen
        <select value={pageSize} onChange={(event) => onPageSize(Number(event.target.value))} className='rounded-md border border-slate-300 px-2 py-1'>
          {PAGE_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}
        </select>
      </label>
      <div className='ml-auto flex items-center gap-2'>
        <button type='button' disabled={page <= 1} onClick={() => onPage(page - 1)} className={button}>
          <ChevronLeft className='h-4 w-4' /> Zurück
        </button>
        <span>
          Seite {page} von {pages}
        </span>
        <button type='button' disabled={page >= pages} onClick={() => onPage(page + 1)} className={button}>
          Weiter <ChevronRight className='h-4 w-4' />
        </button>
      </div>
    </div>
  );
}

