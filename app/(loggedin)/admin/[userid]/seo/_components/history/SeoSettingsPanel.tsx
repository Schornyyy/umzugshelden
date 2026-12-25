"use client";

import { addGoogleUpdateAction, saveSeoBudgetAction } from "@/actions/seoHistoryActions";
import type { HistoryOverviewView } from "@/types/seo/SeoHistory";
import { Settings2 } from "lucide-react";
import { useState } from "react";
import { authInput, button, day } from "./historyUi";

/** Kosten (DataForSEO-Budget), Stand des Search-Console-Archivs und Google-Updates von Hand. */
export default function SeoSettingsPanel({ view, reload }: { view: HistoryOverviewView; reload: () => void }) {
  const [budget, setBudget] = useState(String(view.usage.budget));
  const [update, setUpdate] = useState({ title: "", from: "", to: "" });
  const [message, setMessage] = useState("");

  async function save(run: () => Promise<{ success: boolean; error?: string }>, done: string) {
    const result = await run();
    setMessage(result.success ? done : result.error ?? "Fehler");
    if (result.success) reload();
  }

  const share = view.usage.budget ? Math.min(1, view.usage.spent / view.usage.budget) : 0;

  return (
    <section className='rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-700 shadow-sm'>
      <h2 className='flex items-center gap-2 text-lg font-semibold text-slate-950'><Settings2 className='h-5 w-5 text-slate-600' /> Kosten und Daten</h2>
      <div className='mt-4 grid gap-6 lg:grid-cols-2'>
        <div className='space-y-3'>
          <p className='font-medium text-slate-900'>DataForSEO diesen Monat</p>
          <p>
            <span className='text-2xl font-bold text-slate-950'>{view.usage.spent.toFixed(2)} $</span> von {view.usage.budget.toFixed(2)} $ · {view.usage.calls} Abfragen
          </p>
          <div className='h-2 rounded-full bg-slate-100' role='img' aria-label={`${Math.round(share * 100)} % des Budgets verbraucht`}>
            <div className={`h-2 rounded-full ${share >= 0.9 ? "bg-red-600" : share >= 0.6 ? "bg-amber-500" : "bg-emerald-600"}`} style={{ width: `${Math.round(share * 100)}%` }} />
          </div>
          <form
            className='flex flex-wrap items-end gap-2'
            onSubmit={(event) => {
              event.preventDefault();
              void save(async () => saveSeoBudgetAction({ ...(await authInput()), monthlyBudgetUsd: Number(budget.replace(",", ".")) }), "Budget gespeichert.");
            }}>
            <label className='flex flex-col gap-1'>
              Monatsbudget ($)
              <input value={budget} onChange={(event) => setBudget(event.target.value)} inputMode='decimal' className='w-32 rounded-md border border-slate-300 px-2 py-1.5' />
            </label>
            <button type='submit' className={button}>Speichern</button>
          </form>
          <p className='text-xs text-slate-500'>Ist die Grenze erreicht, fragt das SEO-Center nichts mehr bei DataForSEO ab (Top-5-Vergleiche, Keyword-Recherche). Die Search Console ist kostenlos.</p>
        </div>

        <div className='space-y-3'>
          <p className='font-medium text-slate-900'>Search-Console-Verlauf</p>
          <p>
            Gespeichert: {view.archive?.firstDate ? `${day(view.archive.firstDate)} bis ${day(view.archive.lastDate!)}` : "noch nichts"}.
            {view.archive?.pendingMonths ? ` Es werden noch ${view.archive.pendingMonths} Monat(e) nachgeladen.` : ""}
          </p>
          {view.archive?.errors.map((error) => <p key={error} className='text-red-700'>{error}</p>)}
          <form
            className='flex flex-wrap items-end gap-2'
            onSubmit={(event) => {
              event.preventDefault();
              void save(async () => addGoogleUpdateAction({ ...(await authInput()), ...update, to: update.to || update.from }), "Google-Update eingetragen.");
            }}>
            <label className='flex flex-col gap-1'>
              Google-Update nachtragen
              <input required value={update.title} onChange={(event) => setUpdate({ ...update, title: event.target.value })} placeholder='z. B. Core Update' className='rounded-md border border-slate-300 px-2 py-1.5' />
            </label>
            <label className='flex flex-col gap-1'>von<input required type='date' value={update.from} onChange={(event) => setUpdate({ ...update, from: event.target.value })} className='rounded-md border border-slate-300 px-2 py-1.5' /></label>
            <label className='flex flex-col gap-1'>bis<input type='date' value={update.to} onChange={(event) => setUpdate({ ...update, to: event.target.value })} className='rounded-md border border-slate-300 px-2 py-1.5' /></label>
            <button type='submit' className={button}>Eintragen</button>
          </form>
          <p className='text-xs text-slate-500'>Google-Updates erscheinen als mögliche Ursache bei Veränderungen in diesem Zeitraum.</p>
        </div>
      </div>
      {message && <p role='status' className='mt-3 text-emerald-800'>{message}</p>}
    </section>
  );
}
