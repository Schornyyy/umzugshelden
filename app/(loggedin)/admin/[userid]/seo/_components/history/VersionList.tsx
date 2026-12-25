"use client";

import { compareSeoVersionsAction, restoreSeoVersionAction } from "@/actions/seoHistoryActions";
import type { PageVersionMeta, VersionComparison } from "@/types/seo/SeoHistory";
import { LoaderCircle, RotateCcw } from "lucide-react";
import { useState } from "react";
import { authInput, button, day, primaryButton, TRIGGER_LABELS } from "./historyUi";
import VersionDiff from "./VersionDiff";

const time = (at: number) => `${day(at)}, ${new Date(at).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" })} Uhr`;

export default function VersionList({ versions, onRestored }: { versions: PageVersionMeta[]; onRestored: () => void }) {
  const [comparison, setComparison] = useState<VersionComparison | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [shown, setShown] = useState(10);

  async function compare(versionId: string, otherId?: string) {
    setBusy(versionId);
    setMessage("");
    const result = await compareSeoVersionsAction({ ...(await authInput()), versionId, otherId });
    setBusy("");
    if (result.success) setComparison(result.data);
    else setMessage(result.error);
  }

  async function restore(version: PageVersionMeta) {
    const text = version.existed
      ? `Den Stand von vor der Änderung vom ${time(version.at)} wiederherstellen? Die Seite geht sofort so online.`
      : "Vor dieser Änderung gab es die Seite nicht. Wiederherstellen entfernt sie wieder. Fortfahren?";
    if (!window.confirm(text)) return;
    setBusy(version.id);
    const result = await restoreSeoVersionAction({ ...(await authInput()), versionId: version.id });
    setBusy("");
    setMessage(result.success ? "Stand wiederhergestellt. Die Seite wird neu erzeugt." : result.error);
    if (result.success) {
      setComparison(null);
      onRestored();
    }
  }

  const toggle = (id: string) => setSelected((current) => (current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id].slice(-2)));

  if (!versions.length) return <p className='text-slate-500'>Für diese Seite ist noch keine Änderung gespeichert.</p>;

  return (
    <div className='space-y-3'>
      {message && <p role='status' className='rounded-md bg-slate-100 p-2'>{message}</p>}
      {selected.length === 2 && (
        <button type='button' onClick={() => void compare(selected[0], selected[1])} className={primaryButton}>Die zwei ausgewählten Stände vergleichen</button>
      )}
      {comparison && <VersionDiff comparison={comparison} onClose={() => setComparison(null)} />}
      <ul className='divide-y divide-slate-100'>
        {versions.slice(0, shown).map((version) => (
          <li key={version.id} className='py-3'>
            <label className='flex items-start gap-2'>
              <input type='checkbox' checked={selected.includes(version.id)} onChange={() => toggle(version.id)} className='mt-1' aria-label={`Stand vom ${time(version.at)} zum Vergleichen auswählen`} />
              <span className='min-w-0'>
                <span className='block font-medium text-slate-900'>{time(version.at)} · {TRIGGER_LABELS[version.trigger] ?? version.trigger}</span>
                <span className='block break-words text-xs text-slate-600'>{version.reason} · {version.actor}</span>
                <span className='block break-words text-xs text-slate-600'>{version.summary.text}</span>
              </span>
            </label>
            <div className='mt-2 flex flex-wrap gap-2'>
              <button type='button' disabled={busy === version.id} onClick={() => void compare(version.id)} className={button}>
                {busy === version.id && <LoaderCircle className='h-4 w-4 animate-spin' />} Was wurde geändert?
              </button>
              <button type='button' onClick={() => void compare(version.id, "heute")} className={button}>Mit heute vergleichen</button>
              {version.restorable && (
                <button type='button' disabled={busy === version.id} onClick={() => void restore(version)} className={button}>
                  <RotateCcw className='h-4 w-4' /> Diesen Stand wiederherstellen
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {versions.length > shown && <button type='button' onClick={() => setShown(shown + 20)} className='text-sm font-medium text-blue-700'>Ältere anzeigen</button>}
    </div>
  );
}
