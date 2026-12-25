"use client";

import type { SeoMoneyLoopChange, SeoMoneyLoopVerdict } from "@/types/seo/SeoMoneyLoop";
import { DEFAULT_MONEY_LOOP_SETTINGS } from "@/types/seo/SeoMoneyLoop";
import { seoPageName } from "@/lib/seoCenterLabels";
import { Gauge, ListChecks, LoaderCircle, Play, RefreshCcw, Undo2 } from "lucide-react";
import Link from "next/link";
import { Tile } from "./SeoUi";
import { useSeoMoneyLoop } from "./useSeoMoneyLoop";

const VERDICTS: Record<SeoMoneyLoopVerdict, { label: string; tone: string }> = {
  pending: { label: "Kontrolle läuft", tone: "bg-blue-50 text-blue-800" },
  improved: { label: "verbessert", tone: "bg-emerald-50 text-emerald-800" },
  neutral: { label: "unverändert", tone: "bg-slate-100 text-slate-700" },
  worse: { label: "verschlechtert", tone: "bg-amber-50 text-amber-800" },
  reverted: { label: "zurückgesetzt", tone: "bg-red-50 text-red-700" },
  unchanged: { label: "übersprungen", tone: "bg-slate-100 text-slate-500" },
};

const formatDate = (value: number) => new Date(value).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "2-digit" });
const formatDateTime = (value: number) => new Date(value).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const position = (value: number | null | undefined) => (value === null || value === undefined ? "–" : value.toLocaleString("de-DE"));

const SMALL_BUTTON = "inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs font-semibold disabled:opacity-50";

type ChangeRowProps = {
  change: SeoMoneyLoopChange;
  userId: string;
  evaluateAfterDays: number;
  busy: string | null;
  onUpdate: (change: SeoMoneyLoopChange, action: "evaluate" | "revert") => void;
};

function ChangeRow({ change, userId, evaluateAfterDays, busy, onUpdate }: ChangeRowProps) {
  const verdict = VERDICTS[change.verdict];
  const dueAt = change.startedAt + evaluateAfterDays * 24 * 60 * 60 * 1_000;
  return (
    <tr className='border-t border-slate-100 align-top'>
      <td className='py-2 pr-3'>
        <Link href={`/admin/${encodeURIComponent(userId)}/seo/${change.pageId}`} className='font-medium text-blue-700 hover:underline' title={change.path}>{seoPageName(change)}</Link>
        <p className='text-xs text-slate-500'>{change.path} · {change.reason}</p>
      </td>
      <td className='py-2 pr-3 whitespace-nowrap'>{formatDate(change.startedAt)}</td>
      <td className='py-2 pr-3 whitespace-nowrap'>
        {position(change.baseline.position)} → {change.current ? position(change.current.position) : "…"}
      </td>
      <td className='py-2 pr-3 whitespace-nowrap'>
        {change.baseline.clicks} → {change.current ? change.current.clicks : "…"}
      </td>
      <td className='py-2'>
        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${verdict.tone}`}>{verdict.label}</span>
        <p className='mt-1 text-xs text-slate-500'>{change.verdict === "pending" ? `Bewertung ab ${formatDate(dueAt)}` : change.detail}</p>
        {change.verdict !== "reverted" && change.verdict !== "unchanged" && (
          <div className='mt-1 flex gap-2'>
            <button
              type='button'
              disabled={busy !== null}
              onClick={() => onUpdate(change, "evaluate")}
              title='Jetzt mit den aktuellen Search-Console-Werten vergleichen (vor Ablauf der Wartezeit nur vorläufig)'
              className={`${SMALL_BUTTON} border-slate-300 text-slate-700`}>
              {busy === `evaluate:${change.pageId}:${change.startedAt}` ? <LoaderCircle className='h-3 w-3 animate-spin' /> : <Gauge className='h-3 w-3' />} Jetzt bewerten
            </button>
            <button
              type='button'
              disabled={busy !== null}
              onClick={() => {
                if (window.confirm(`„${seoPageName(change)}“ auf den Stand vor der Überarbeitung zurücksetzen?`)) onUpdate(change, "revert");
              }}
              className={`${SMALL_BUTTON} border-red-200 text-red-700`}>
              {busy === `revert:${change.pageId}:${change.startedAt}` ? <LoaderCircle className='h-3 w-3 animate-spin' /> : <Undo2 className='h-3 w-3' />} Zurücksetzen
            </button>
          </div>
        )}
      </td>
    </tr>
  );
}

/**
 * Money-Page-Automatik: fragt täglich Search Console und Rankings ab, überarbeitet die
 * vielversprechendsten Money Pages und prüft nach einigen Wochen, ob es geholfen hat.
 */
export default function SeoMoneyLoopPanel({ userId, onChanged, onQueued }: { userId: string; onChanged?: () => void; onQueued?: () => void }) {
  const { state, candidates, busy, error, message, save, runNow, loadCandidates, improve, updateChange, checkRanks } = useSeoMoneyLoop(onChanged, onQueued);
  const settings = state?.settings ?? DEFAULT_MONEY_LOOP_SETTINGS;
  const changes = state?.changes ?? [];
  const count = (verdict: SeoMoneyLoopVerdict) => changes.filter((change) => change.verdict === verdict).length;

  return (
    <section className='rounded-xl border border-emerald-200 bg-white p-6 shadow-sm'>
      <div className='flex flex-wrap items-start justify-between gap-4'>
        <div className='max-w-3xl'>
          <h2 className='flex items-center gap-2 text-lg font-semibold text-slate-950'><RefreshCcw className='h-5 w-5 text-emerald-700' /> Money-Page-Automatik</h2>
          <p className='mt-1 text-sm text-slate-600'>
            Läuft jeden Tag im Hintergrund: fragt Search Console und Rankings neu ab (Money Pages alle 3 Tage), wählt die Money Pages mit der größten
            Chance auf mehr Anfragen und lässt sie neu analysieren und überarbeiten. Nach der Wartezeit wird jede Änderung mit den Werten von vorher
            verglichen; hat sie klar geschadet, werden die Inhalte automatisch zurückgesetzt.
          </p>
          <p className='mt-1 text-sm text-slate-600'>
            Jeder Schritt geht auch von Hand: Kandidaten ansehen und einzeln überarbeiten, Rankings sofort prüfen, Änderungen bewerten oder zurücksetzen.
          </p>
        </div>
        <div className='flex flex-wrap gap-2'>
          <button
            type='button'
            disabled={busy !== null}
            onClick={() => void checkRanks()}
            title='Google-Position der am längsten nicht geprüften Money Pages abfragen (bis zu 8, ca. 1 Minute)'
            className='inline-flex items-center gap-2 rounded-md border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 disabled:opacity-50'>
            {busy === "ranks" ? <LoaderCircle className='h-4 w-4 animate-spin' /> : <Gauge className='h-4 w-4' />} Rankings prüfen
          </button>
          <button
            type='button'
            disabled={busy !== null}
            onClick={() => void loadCandidates()}
            className='inline-flex items-center gap-2 rounded-md border border-emerald-300 px-4 py-2.5 text-sm font-semibold text-emerald-800 disabled:opacity-50'>
            {busy === "candidates" ? <LoaderCircle className='h-4 w-4 animate-spin' /> : <ListChecks className='h-4 w-4' />} Kandidaten anzeigen
          </button>
          <button
            type='button'
            disabled={busy !== null}
            onClick={() => void runNow()}
            title='Search Console neu abfragen, fällige Änderungen bewerten und die Tagesauswahl überarbeiten'
            className='inline-flex items-center gap-2 rounded-md bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50'>
            {busy === "run" ? <LoaderCircle className='h-4 w-4 animate-spin' /> : <Play className='h-4 w-4' />} Tageslauf jetzt
          </button>
        </div>
      </div>

      {error && <p role='alert' className='mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700'>{error}</p>}
      {message && <p role='status' className='mt-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800'>{message}</p>}

      {candidates && (
        <div className='mt-5 rounded-lg border border-emerald-200 bg-emerald-50/40 p-4'>
          <p className='text-sm font-semibold text-slate-900'>Nächste Kandidaten ({candidates.length})</p>
          <p className='text-xs text-slate-500'>Seiten, die in der Erfolgskontrolle sind oder kürzlich umgebaut wurden, fehlen hier. Über die Seitendetailansicht kannst du sie trotzdem überarbeiten.</p>
          {candidates.length ? (
            <ul className='mt-3 divide-y divide-emerald-100 text-sm'>
              {candidates.map((candidate) => (
                <li key={candidate.pageId} className='flex flex-wrap items-center justify-between gap-2 py-2'>
                  <span>
                    <Link href={`/admin/${encodeURIComponent(userId)}/seo/${candidate.pageId}`} className='font-medium text-blue-700 hover:underline' title={candidate.path}>{seoPageName(candidate)}</Link>
                    <span className='block text-xs text-slate-500'>{candidate.path} · {candidate.reason}</span>
                  </span>
                  <button
                    type='button'
                    disabled={busy !== null}
                    onClick={() => void improve(candidate)}
                    title='Neu analysieren und gegen die Top 5 umbauen (mit Backup und Erfolgskontrolle)'
                    className={`${SMALL_BUTTON} border-emerald-300 bg-white text-emerald-800`}>
                    {busy === `improve:${candidate.pageId}` ? <LoaderCircle className='h-3 w-3 animate-spin' /> : <Play className='h-3 w-3' />} Überarbeiten
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className='mt-2 text-sm text-slate-600'>Gerade braucht keine Money Page eine Überarbeitung.</p>
          )}
        </div>
      )}

      <div className='mt-5 flex flex-wrap items-center gap-x-6 gap-y-3 text-sm text-slate-800'>
        <label className='inline-flex items-center gap-2 font-medium'>
          <input type='checkbox' checked={settings.enabled} disabled={busy !== null} onChange={(event) => void save({ ...settings, enabled: event.target.checked })} />
          Automatik aktiv
        </label>
        <label className='font-medium'>
          Seiten pro Tag
          <select value={settings.maxPerDay} disabled={busy !== null} onChange={(event) => void save({ ...settings, maxPerDay: Number(event.target.value) })} className='ml-2 rounded-md border border-slate-300 px-2 py-1.5'>
            {[1, 2, 3, 4, 5, 6, 8, 10].map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
        </label>
        <label className='font-medium'>
          Erfolgskontrolle nach
          <select value={settings.evaluateAfterDays} disabled={busy !== null} onChange={(event) => void save({ ...settings, evaluateAfterDays: Number(event.target.value) })} className='ml-2 rounded-md border border-slate-300 px-2 py-1.5'>
            {[21, 28, 42, 56].map((value) => <option key={value} value={value}>{value} Tagen</option>)}
          </select>
        </label>
        <label className='inline-flex items-center gap-2 font-medium'>
          <input type='checkbox' checked={settings.autoRevert} disabled={busy !== null} onChange={(event) => void save({ ...settings, autoRevert: event.target.checked })} />
          Verschlechterungen automatisch zurücksetzen
        </label>
        {busy === "load" && <LoaderCircle className='h-4 w-4 animate-spin text-slate-400' />}
      </div>

      <div className='mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5'>
        <Tile label='Letzter Lauf' value={state?.lastRunAt ? formatDateTime(state.lastRunAt) : "–"} hint={settings.enabled ? "täglich automatisch" : "pausiert"} />
        <Tile label='Kontrolle läuft' value={count("pending")} tone='bg-blue-50 text-blue-900' />
        <Tile label='Verbessert' value={count("improved")} tone='bg-emerald-50 text-emerald-900' />
        <Tile label='Unverändert' value={count("neutral")} />
        <Tile label='Zurückgesetzt / verschlechtert' value={count("reverted") + count("worse")} tone='bg-amber-50 text-amber-900' />
      </div>

      {changes.length > 0 && (
        <div className='mt-5 overflow-x-auto'>
          <table className='w-full text-left text-sm'>
            <thead className='text-xs uppercase tracking-wide text-slate-500'>
              <tr>
                <th className='pb-2 pr-3 font-medium'>Seite</th>
                <th className='pb-2 pr-3 font-medium'>Überarbeitet</th>
                <th className='pb-2 pr-3 font-medium'>Ø Position</th>
                <th className='pb-2 pr-3 font-medium'>Klicks (30 T.)</th>
                <th className='pb-2 font-medium'>Ergebnis</th>
              </tr>
            </thead>
            <tbody>
              {changes.slice(0, 40).map((change) => (
                <ChangeRow
                  key={`${change.pageId}-${change.startedAt}`}
                  change={change}
                  userId={userId}
                  evaluateAfterDays={settings.evaluateAfterDays}
                  busy={busy}
                  onUpdate={(target, action) => void updateChange(target, action)}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {(state?.log.length ?? 0) > 0 && (
        <details className='mt-5 text-sm'>
          <summary className='cursor-pointer font-medium text-slate-700'>Protokoll</summary>
          <ul className='mt-2 space-y-1 text-slate-600'>
            {state!.log.slice(0, 30).map((entry, index) => (
              <li key={`${entry.at}-${index}`}><span className='text-xs text-slate-400'>{formatDateTime(entry.at)}</span> {entry.message}</li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
