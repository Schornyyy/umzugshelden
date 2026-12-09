"use client";

import { applySeoMetaAction, applySeoRewriteAction, undoSeoRewriteAction } from "@/actions/seoCenterActions";
import { getAdminIdToken } from "@/lib/adminIdToken";
import type { SeoCenterAudit, SeoCenterPage, SeoPlanAction } from "@/types/seo/SeoCenter";
import { Check, LoaderCircle, RotateCcw, Sparkles, Wand2 } from "lucide-react";
import { useState } from "react";

const counter = (value: string, max: number) => `${value.length}/${max}`;

const PLAN_STYLES: Record<SeoPlanAction, string> = {
  neu: "bg-emerald-50 text-emerald-800",
  überarbeiten: "bg-blue-50 text-blue-800",
  entfernen: "bg-red-50 text-red-800",
  behalten: "bg-slate-100 text-slate-600",
};
const CHANGE_LABELS = { update: "überarbeitet", add: "neu", remove: "entfernt" } as const;
const CHANGE_STYLES = { update: PLAN_STYLES.überarbeiten, add: PLAN_STYLES.neu, remove: PLAN_STYLES.entfernen } as const;

export default function SeoApplyPanel({
  ownerId,
  page,
  audit,
  onApplied,
}: {
  ownerId: string;
  page: SeoCenterPage;
  audit: SeoCenterAudit;
  onApplied: () => Promise<void>;
}) {
  const [title, setTitle] = useState(audit.report.recommendedTitle);
  const [description, setDescription] = useState(audit.report.recommendedMetaDescription);
  const [busy, setBusy] = useState<"meta" | "rewrite" | "undo" | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function applyMeta() {
    setBusy("meta");
    setError("");
    const result = await applySeoMetaAction({ token: await getAdminIdToken(), ownerId, auditId: audit.id, title, description });
    if (result.success) setMessage("Title und Meta-Description wurden übernommen.");
    else setError(result.error);
    await onApplied();
    setBusy(null);
  }

  async function applyRewrite() {
    if (!window.confirm("Die KI baut die Seite anhand der Wettbewerbsanalyse um: Blöcke werden überarbeitet, entfernt oder neu angelegt und gehen direkt live. Vorher wird ein Backup gespeichert. Fortfahren?")) return;
    setBusy("rewrite");
    setError("");
    const result = await applySeoRewriteAction({ token: await getAdminIdToken(), ownerId, auditId: audit.id });
    if (result.success) setMessage(`Seite umgebaut: ${result.data.updated} Blöcke überarbeitet, ${result.data.added} neu, ${result.data.removed} entfernt.`);
    else setError(result.error);
    await onApplied();
    setBusy(null);
  }

  async function undoRewrite() {
    if (!window.confirm("Seite auf den Stand vor dem KI-Umbau zurücksetzen?")) return;
    setBusy("undo");
    setError("");
    const result = await undoSeoRewriteAction({ token: await getAdminIdToken(), ownerId, auditId: audit.id });
    if (result.success) setMessage("Die Seite wurde auf den vorherigen Stand zurückgesetzt.");
    else setError(result.error);
    await onApplied();
    setBusy(null);
  }

  const plan = (audit.report.optimizationPlan ?? []).filter((step) => step.action !== "behalten");
  const rewrite = audit.rewrite && !audit.rewrite.undoneAt ? audit.rewrite : null;

  if (!page.editable) {
    return (
      <section className='rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900'>
        Diese Seite liegt im Code (Startseite/statische Seite) und kann nicht automatisch geändert werden.
        Die Empfehlungen unten bitte manuell umsetzen.
      </section>
    );
  }

  return (
    <section className='grid gap-4 lg:grid-cols-2'>
      <div className='rounded-xl border border-slate-200 bg-white p-5'>
        <h3 className='flex items-center gap-2 font-semibold text-slate-950'><Wand2 className='h-4 w-4 text-blue-700' /> Title & Meta-Description</h3>
        <label className='mt-3 block text-sm font-medium text-slate-800'>
          <span className='flex justify-between'>Title <span className='font-normal text-slate-500'>{counter(title, 60)}</span></span>
          <input value={title} onChange={(event) => setTitle(event.target.value)} className='mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm' />
        </label>
        <label className='mt-3 block text-sm font-medium text-slate-800'>
          <span className='flex justify-between'>Meta-Description <span className='font-normal text-slate-500'>{counter(description, 158)}</span></span>
          <textarea rows={3} value={description} onChange={(event) => setDescription(event.target.value)} className='mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm' />
        </label>
        <p className='mt-2 text-xs text-slate-500'>
          Aktuell: {audit.ownMetrics ? `„${audit.ownMetrics.title}“` : "nicht abrufbar"}
          {page.pageType === "blog" && " · Bei Blogs wird nur die Meta-Description übernommen (der Titel ist zugleich die H1)."}
        </p>
        <button
          type='button'
          disabled={busy !== null || !title.trim() || !description.trim()}
          onClick={() => void applyMeta()}
          className='mt-3 inline-flex items-center gap-2 rounded-md bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50'>
          {busy === "meta" ? <LoaderCircle className='h-4 w-4 animate-spin' /> : audit.metaAppliedAt ? <Check className='h-4 w-4' /> : <Wand2 className='h-4 w-4' />}
          {audit.metaAppliedAt ? "Erneut übernehmen" : "Übernehmen"}
        </button>
      </div>

      <div className='rounded-xl border border-violet-200 bg-white p-5'>
        <h3 className='flex items-center gap-2 font-semibold text-slate-950'><Sparkles className='h-4 w-4 text-violet-700' /> Seite gegen die Top 5 umbauen</h3>
        <p className='mt-1 text-xs text-slate-500'>
          Die KI überarbeitet bestehende Pagebuilder-Blöcke, entfernt schwache und legt fehlende Abschnitte neu an.
          Bilder, Layout und Kontaktblöcke bleiben erhalten; danach ist alles weiter im Pagebuilder bearbeitbar.
        </p>
        {rewrite ? (
          <ul className='mt-3 max-h-64 space-y-1.5 overflow-auto text-sm'>
            {rewrite.changes.map((change) => (
              <li key={`${change.op}-${change.blockId}`} className='flex items-start gap-2'>
                <span className={`mt-0.5 shrink-0 rounded px-1.5 py-0.5 text-[11px] font-semibold ${CHANGE_STYLES[change.op]}`}>{CHANGE_LABELS[change.op]}</span>
                <span><span className='font-medium text-slate-900'>{change.heading}</span>{change.reason && <span className='block text-xs text-slate-500'>{change.reason}</span>}</span>
              </li>
            ))}
          </ul>
        ) : plan.length > 0 ? (
          <ul className='mt-3 max-h-64 space-y-1.5 overflow-auto text-sm'>
            {plan.map((step, index) => (
              <li key={`${step.action}-${index}`} className='flex items-start gap-2'>
                <span className={`mt-0.5 shrink-0 rounded px-1.5 py-0.5 text-[11px] font-semibold ${PLAN_STYLES[step.action]}`}>{step.action}</span>
                <span><span className='font-medium text-slate-900'>{step.target}</span><span className='block text-xs text-slate-500'>{step.reason}</span></span>
              </li>
            ))}
          </ul>
        ) : (
          audit.report.contentGaps.length > 0 && (
            <p className='mt-3 text-sm text-slate-600'>Fehlende Themen: {audit.report.contentGaps.map((gap) => gap.heading).join(" · ")}</p>
          )
        )}
        <div className='mt-4 flex flex-wrap gap-2'>
          <button
            type='button'
            disabled={busy !== null}
            onClick={() => void applyRewrite()}
            className='inline-flex items-center gap-2 rounded-md bg-violet-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50'>
            {busy === "rewrite" ? <LoaderCircle className='h-4 w-4 animate-spin' /> : <Sparkles className='h-4 w-4' />}
            {busy === "rewrite" ? "KI baut um (bis 60 s) …" : rewrite ? "Erneut umbauen" : "Jetzt umbauen"}
          </button>
          {rewrite && (
            <button
              type='button'
              disabled={busy !== null}
              onClick={() => void undoRewrite()}
              className='inline-flex items-center gap-2 rounded-md border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 disabled:opacity-50'>
              {busy === "undo" ? <LoaderCircle className='h-4 w-4 animate-spin' /> : <RotateCcw className='h-4 w-4' />}
              Rückgängig
            </button>
          )}
        </div>
        {!audit.competitorAnalysis && (
          <p className='mt-2 text-xs text-amber-700'>Diese Analyse ist älter – für den vollständigen Top-5-Vergleich bitte oben „Neu analysieren“.</p>
        )}
      </div>

      {(message || error) && (
        <p role={error ? "alert" : "status"} className={`rounded-md p-3 text-sm lg:col-span-2 ${error ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-800"}`}>
          {error || message}
        </p>
      )}
    </section>
  );
}
