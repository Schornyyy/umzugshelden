"use client";

import { Progress } from "@/components/ui/progress";
import { DEFAULT_AUTOPILOT_SETTINGS, type SeoAutopilotLogEntry, type SeoAutopilotPhase, type SeoAutopilotSettings } from "@/types/seo/SeoAutopilot";
import { AlertTriangle, Bot, CheckCircle2, ClipboardList, Info, LoaderCircle, Play, Square } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useSeoAutopilot } from "./useSeoAutopilot";

const PHASES: Array<{ key: SeoAutopilotPhase; label: string }> = [
  { key: "plan", label: "Daten & Plan" },
  { key: "cannibalization", label: "Kannibalisierung" },
  { key: "optimize", label: "Seiten optimieren" },
  { key: "content", label: "Neue Inhalte" },
  { key: "summary", label: "Abschluss" },
];

const LOG_ICONS: Record<SeoAutopilotLogEntry["kind"], typeof Info> = { info: Info, change: CheckCircle2, warning: AlertTriangle };
const LOG_TONES: Record<SeoAutopilotLogEntry["kind"], string> = { info: "text-slate-500", change: "text-emerald-600", warning: "text-amber-600" };

function NumberField({ label, value, max, onChange }: { label: string; value: number; max: number; onChange: (value: number) => void }) {
  return (
    <label className='text-sm font-medium text-slate-800'>
      {label}
      <input
        type='number'
        min={0}
        max={max}
        value={value}
        onChange={(event) => onChange(Math.max(0, Math.min(max, Number(event.target.value) || 0)))}
        className='ml-2 w-20 rounded-md border border-slate-300 px-2 py-1.5'
      />
    </label>
  );
}

/** Button für einen einzelnen Planpunkt („von Hand anstoßen“). */
function ItemButton({ label, doneLabel, done, busy, disabled, title, onClick }: { label: string; doneLabel: string; done: boolean; busy: boolean; disabled: boolean; title?: string; onClick: () => void }) {
  if (done) return <span className='mt-1 inline-flex items-center gap-1 text-xs font-medium text-emerald-700'><CheckCircle2 className='h-3.5 w-3.5' /> {doneLabel}</span>;
  return (
    <button
      type='button'
      disabled={disabled || busy}
      title={title}
      onClick={onClick}
      className='mt-1 inline-flex items-center gap-1 rounded border border-emerald-300 px-2 py-0.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50'>
      {busy ? <LoaderCircle className='h-3 w-3 animate-spin' /> : <Play className='h-3 w-3' />} {label}
    </button>
  );
}

/**
 * Autopilot: vollautomatisch (Kannibalisierung auflösen, Rankings verbessern, neue Inhalte)
 * oder nur als Plan, dessen Punkte einzeln von Hand angestoßen werden.
 */
export default function SeoAutopilotPanel({ userId, onChanged, onQueued }: { userId: string; onChanged?: () => void; onQueued?: () => void }) {
  const { autopilot, busy, driving, progress, error, message, itemBusy, start, plan: createPlan, runItem, resume, stop, drive } = useSeoAutopilot(onChanged, onQueued);
  // Bis zur ersten Änderung gelten die Einstellungen des letzten Laufs
  const [edited, setSettings] = useState<SeoAutopilotSettings | null>(null);
  const settings = edited ?? autopilot?.settings ?? DEFAULT_AUTOPILOT_SETTINGS;
  const running = autopilot?.status === "running";
  const phaseIndex = autopilot ? PHASES.findIndex((phase) => phase.key === autopilot.phase) : -1;
  const plan = autopilot?.plan;
  const planned = autopilot?.status === "planned";
  // Einzelne Punkte gehen, solange der Autopilot nicht selbst arbeitet
  const itemsDisabled = running || busy || itemBusy !== null;
  const item = (kind: "cannibal" | "improve" | "gap", key: string) => ({ busy: itemBusy === `${kind}:${key}`, disabled: itemsDisabled, onClick: () => void runItem(kind, key) });

  return (
    <section className='rounded-xl border border-emerald-200 bg-white p-6 shadow-sm'>
      <div className='flex flex-wrap items-start justify-between gap-4'>
        <div className='max-w-3xl'>
          <h2 className='flex items-center gap-2 text-lg font-semibold text-slate-950'><Bot className='h-5 w-5 text-emerald-700' /> SEO-Autopilot</h2>
          <p className='mt-1 text-sm text-slate-600'>
            Wertet die Search Console aus, löst Kannibalisierung auf (die stärkste Seite behält das Thema, die anderen bekommen ein eigenes Keyword),
            verbessert Seiten, die schon auf Position 4–20 stehen, und erstellt neue Ratgeber für Suchanfragen ohne passende Seite.
            Jeder Umbau wird gesichert und lässt sich auf der Seitendetailansicht rückgängig machen.
          </p>
          <p className='mt-1 text-sm text-slate-600'>
            Lieber selbst entscheiden? Mit <strong>„Nur Plan erstellen“</strong> wird nichts geändert. Danach stößt du jeden Punkt einzeln an oder setzt den ganzen Plan auf einmal um.
          </p>
        </div>
        {running ? (
          <div className='flex gap-2'>
            {!driving && (
              <button type='button' onClick={() => void drive()} className='inline-flex items-center gap-2 rounded-md border border-emerald-300 px-4 py-2.5 text-sm font-semibold text-emerald-800'>
                <Play className='h-4 w-4' /> Hier weiterarbeiten
              </button>
            )}
            <button type='button' disabled={busy} onClick={() => void stop()} className='inline-flex items-center gap-2 rounded-md border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 disabled:opacity-50'>
              <Square className='h-4 w-4' /> Stoppen
            </button>
          </div>
        ) : autopilot?.plan ? (
          <button
            type='button'
            disabled={busy || itemBusy !== null}
            onClick={() => {
              if (!planned || window.confirm("Ganzen Plan umsetzen?\n\nAlle noch nicht angestoßenen Punkte werden automatisch erledigt: Keywords ändern, Seiten live umbauen, Ratgeber erstellen.")) void resume();
            }}
            title={planned ? "Alle noch offenen Punkte des Plans automatisch umsetzen" : "Offene Seiten weiter umbauen und fehlgeschlagene Ratgeber erneut erstellen"}
            className='inline-flex items-center gap-2 rounded-md border border-emerald-300 px-4 py-2.5 text-sm font-semibold text-emerald-800 disabled:opacity-50'>
            <Play className='h-4 w-4' /> {planned ? "Ganzen Plan umsetzen" : "Letzten Lauf fortsetzen"}
          </button>
        ) : null}
      </div>

      {!running && (
        <div className='mt-5 flex flex-wrap items-end gap-4 rounded-lg bg-slate-50 p-4'>
          <NumberField label='Seiten optimieren (max.)' value={settings.maxOptimize} max={300} onChange={(maxOptimize) => setSettings({ ...settings, maxOptimize })} />
          <NumberField label='Neue Ratgeber (max.)' value={settings.maxNewArticles} max={20} onChange={(maxNewArticles) => setSettings({ ...settings, maxNewArticles })} />
          <label className='flex items-center gap-2 text-sm text-slate-700'>
            <input type='checkbox' checked={settings.autoPublish} onChange={(event) => setSettings({ ...settings, autoPublish: event.target.checked })} className='h-4 w-4' />
            neue Ratgeber direkt veröffentlichen
          </label>
          <label className='flex items-center gap-2 text-sm text-slate-700'>
            <input type='checkbox' checked={settings.weekly} onChange={(event) => setSettings({ ...settings, weekly: event.target.checked })} className='h-4 w-4' />
            jede Woche automatisch wiederholen
          </label>
          <button
            type='button'
            disabled={busy}
            onClick={() => void createPlan(settings)}
            title='Search Console auswerten und Vorschläge erstellen – ohne etwas zu ändern (ca. 1 Minute)'
            className='ml-auto inline-flex items-center gap-2 rounded-md border border-emerald-300 bg-white px-5 py-2.5 text-sm font-semibold text-emerald-800 disabled:opacity-50'>
            {busy ? <LoaderCircle className='h-4 w-4 animate-spin' /> : <ClipboardList className='h-4 w-4' />}
            Nur Plan erstellen
          </button>
          <button
            type='button'
            disabled={busy}
            onClick={() => {
              const cost = (settings.maxOptimize * 0.008).toFixed(2);
              if (
                window.confirm(
                  `Autopilot starten?\n\nBis zu ${settings.maxOptimize} Seiten werden analysiert und direkt live umgebaut, Kannibalisierung wird über neue Keywords aufgelöst` +
                    ` und bis zu ${settings.maxNewArticles} neue Ratgeber ${settings.autoPublish ? "werden veröffentlicht" : "landen zur Freigabe"}.\n` +
                    `Kosten ca. ${cost} $ DataForSEO + KI. Dauer: Optimierung ca. 10–20 Min., neue Ratgeber bis ca. 1 Stunde.`,
                )
              ) {
                void start(settings);
              }
            }}
            className='inline-flex items-center gap-2 rounded-md bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50'>
            {busy ? <LoaderCircle className='h-4 w-4 animate-spin' /> : <Bot className='h-4 w-4' />}
            Autopilot starten
          </button>
        </div>
      )}

      {error && <p role='alert' className='mt-3 rounded-md bg-red-50 p-3 text-sm text-red-700'>{error}</p>}
      {message && <p role='status' className='mt-3 rounded-md bg-emerald-50 p-3 text-sm text-emerald-800'>{message}</p>}

      {autopilot && (
        <div className='mt-5 space-y-4'>
          {!planned && <ol className='flex flex-wrap gap-2 text-xs font-medium'>
            {PHASES.map((phase, index) => {
              const done = autopilot.phase === "done" || index < phaseIndex;
              const current = running && index === phaseIndex;
              return (
                <li
                  key={phase.key}
                  className={`flex items-center gap-1.5 rounded-full px-3 py-1 ${current ? "bg-emerald-700 text-white" : done ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-500"}`}>
                  {current && <LoaderCircle className='h-3 w-3 animate-spin' />}
                  {done && !current && <CheckCircle2 className='h-3 w-3' />}
                  {index + 1}. {phase.label}
                </li>
              );
            })}
          </ol>}
          <p className='text-sm text-slate-600'>
            {running
              ? driving
                ? "Läuft in diesem Fenster."
                : "Läuft im Hintergrund (Cron alle 2 Minuten)."
              : planned
                ? "Plan bereit – Punkte einzeln anstoßen oder ganzen Plan umsetzen."
                : autopilot.status === "completed"
                  ? "Abgeschlossen"
                  : "Gestoppt"}
            {" · "}
            {planned ? "erstellt" : "gestartet"} {new Date(autopilot.startedAt).toLocaleString("de-DE")}
            {autopilot.finishedAt && ` · beendet ${new Date(autopilot.finishedAt).toLocaleString("de-DE")}`}
          </p>
          {autopilot.progress && autopilot.progress.total > 0 && (
            <div>
              <Progress value={Math.round((autopilot.progress.done / autopilot.progress.total) * 100)} />
              <p className='mt-1 text-xs text-slate-500'>{autopilot.progress.done}/{autopilot.progress.total}</p>
            </div>
          )}
          {progress && running && <p className='truncate text-xs text-slate-500'>{progress}</p>}

          <div className='grid grid-cols-2 gap-3 md:grid-cols-4'>
            {[
              ["Keywords neu ausgerichtet", autopilot.stats.keywordsChanged],
              ["Seiten umgebaut", autopilot.stats.optimized],
              ["Ratgeber geplant", autopilot.stats.articlesQueued],
              ["Ratgeber veröffentlicht", autopilot.stats.articlesPublished],
            ].map(([label, value]) => (
              <div key={label} className='rounded-lg bg-slate-50 p-3'>
                <p className='text-xs text-slate-500'>{label}</p>
                <p className='text-2xl font-bold text-slate-900'>{value}</p>
              </div>
            ))}
          </div>

          {plan && (
            <details open={planned} className='rounded-lg border border-slate-200 p-3'>
              <summary className='cursor-pointer text-sm font-semibold text-slate-900'>
                Plan: {plan.cannibalization.filter((group) => group.decision?.real).length} Kannibalisierungen · {plan.improve.length} Seiten mit Potenzial ·{" "}
                {plan.content.filter((gap) => gap.decision === "blog").length} neue Themen
              </summary>
              <div className='mt-3 grid gap-4 lg:grid-cols-3'>
                <div>
                  <p className='text-xs font-semibold uppercase text-slate-500'>Kannibalisierung</p>
                  <ul className='mt-1 space-y-2 text-sm'>
                    {plan.cannibalization.map((group) => (
                      <li key={group.query}>
                        <span className='font-medium'>„{group.query}“</span> <span className='text-slate-500'>· {group.impressions} Impr.</span>
                        <span className={`block text-xs ${group.decision?.real ? "text-amber-700" : "text-slate-500"}`}>
                          {group.decision ? (group.decision.real ? `Echt – ${group.decision.primaryPath} behält das Thema` : `Kein Konflikt: ${group.decision.note}`) : group.pages.map((entry) => entry.path).join(", ")}
                        </span>
                        {group.decision?.real && group.decision.changes.map((change) => (
                          <span key={change.pageId} className='block text-xs text-slate-600'>{change.path}: „{change.oldKeyword}“ → „{change.newKeyword}“</span>
                        ))}
                        {group.decision?.real && (group.decision.changes.length > 0 || group.decision.appliedAt) && (
                          <ItemButton
                            label='Übernehmen'
                            doneLabel='übernommen'
                            done={Boolean(group.decision.appliedAt)}
                            title='Neue Keywords setzen und die betroffenen Seiten überarbeiten lassen'
                            {...item("cannibal", group.query)}
                          />
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className='text-xs font-semibold uppercase text-slate-500'>Gut, aber ausbaufähig</p>
                  <ul className='mt-1 space-y-1.5 text-sm'>
                    {plan.improve.map((candidate) => (
                      <li key={candidate.pageId}>
                        <Link href={`/admin/${encodeURIComponent(userId)}/seo/${candidate.pageId}`} className='text-blue-700 hover:underline'>{candidate.path}</Link>
                        <span className='block text-xs text-slate-500'>{candidate.reason}</span>
                        <ItemButton label='Überarbeiten' doneLabel='eingereiht' done={Boolean(candidate.queuedAt)} title='Neu analysieren und gegen die Top 5 umbauen (mit Backup)' {...item("improve", candidate.pageId)} />
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className='text-xs font-semibold uppercase text-slate-500'>Content-Lücken</p>
                  <ul className='mt-1 space-y-1.5 text-sm'>
                    {plan.content.map((gap) => (
                      <li key={gap.query}>
                        „{gap.query}“ <span className='text-slate-500'>· {gap.impressions} Impr. · Pos. {gap.position}</span>
                        <span className='block text-xs text-slate-500'>
                          {gap.decision === "blog" ? `→ neuer Ratgeber „${gap.keyword}“` : gap.decision === "existing" ? `→ bestehende Seite stärken ${gap.note ?? ""}` : gap.decision === "skip" ? `ignoriert${gap.note ? `: ${gap.note}` : ""}` : ""}
                        </span>
                        {gap.decision === "blog" && <ItemButton label='Ratgeber erstellen' doneLabel='Ratgeber in Arbeit' done={Boolean(gap.queuedAt)} title='Landet nach der Erstellung unter Blog → Vorschläge zur Freigabe' {...item("gap", gap.query)} />}
                        {gap.decision === "existing" && gap.existingPath && <ItemButton label='Seite stärken' doneLabel='eingereiht' done={Boolean(gap.queuedAt)} title={`${gap.existingPath} für diese Anfrage überarbeiten`} {...item("gap", gap.query)} />}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </details>
          )}

          {autopilot.log.length > 0 && (
            <div>
              <p className='text-sm font-semibold text-slate-900'>Protokoll</p>
              <ul className='mt-2 max-h-96 space-y-1.5 overflow-auto text-sm'>
                {autopilot.log.map((entry) => {
                  const Icon = LOG_ICONS[entry.kind];
                  return (
                    <li key={entry.at} className='flex gap-2'>
                      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${LOG_TONES[entry.kind]}`} aria-hidden />
                      <span className='text-slate-700'>
                        <span className='text-xs text-slate-400'>{new Date(entry.at).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })} </span>
                        {entry.pageId ? (
                          <Link href={`/admin/${encodeURIComponent(userId)}/seo/${entry.pageId}`} className='hover:underline'>{entry.text}</Link>
                        ) : (
                          entry.text
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
