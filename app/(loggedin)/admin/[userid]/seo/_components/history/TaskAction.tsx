"use client";

import { restoreSeoVersionAction, setSeoTaskStateAction } from "@/actions/seoHistoryActions";
import type { PageTask } from "@/lib/seoTasks";
import { Check, Clock, Copy, ExternalLink, LoaderCircle, RotateCcw, Sparkles } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { authInput, button, primaryButton, quietButton } from "./historyUi";

/** Aufgaben, die das SEO-Center selbst erledigen kann (Analyse, Umbau, Erfolgskontrolle). */
export const IMPROVABLE_TASKS: ReadonlySet<PageTask["kind"]> = new Set(["titel", "vergleichen"]);

/**
 * Der eine Knopf zur Aufgabe einer Seite, dazu „erledigt“ und „später“.
 * `onImprove`: Seite direkt automatisch verbessern lassen (sonst Link zur Detailseite).
 */
export default function TaskAction({
  task,
  pageId,
  userId,
  onDone,
  onImprove,
  improveDisabled = false,
  showDetailLink = false,
}: {
  task: PageTask;
  pageId: string;
  userId: string;
  onDone: () => void;
  onImprove?: () => void;
  improveDisabled?: boolean;
  /** Zusätzlich „Details“ zur Seite anbieten (in Listen, nicht auf der Detailseite). */
  showDetailLink?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const base = `/admin/${encodeURIComponent(userId)}`;
  const detail = `${base}/seo/${pageId}`;

  async function mark(status: "erledigt" | "später") {
    setBusy(true);
    const result = await setSeoTaskStateAction({ ...(await authInput()), pageId, kind: task.kind, status });
    setBusy(false);
    if (result.success) onDone();
    else setMessage(result.error);
  }

  async function revert() {
    if (!task.versionId || !window.confirm("Den Stand vor dieser Änderung wiederherstellen? Die Seite geht sofort so online.")) return;
    setBusy(true);
    const result = await restoreSeoVersionAction({ ...(await authInput()), versionId: task.versionId });
    setBusy(false);
    setMessage(result.success ? "Wiederhergestellt." : result.error);
    if (result.success) onDone();
  }

  async function copy() {
    await navigator.clipboard.writeText(task.url ?? "");
    setMessage("Adresse kopiert – in der Search Console oben in das Suchfeld einfügen und „Indexierung beantragen“ wählen.");
  }

  const improvable = IMPROVABLE_TASKS.has(task.kind);

  return (
    <div className='space-y-2'>
      <div className='flex flex-wrap items-center gap-2'>
        {task.kind === "indexierung" && (
          <>
            <button type='button' onClick={() => void copy()} className={primaryButton}><Copy className='h-4 w-4' /> Adresse kopieren</button>
            <a href='https://search.google.com/search-console' target='_blank' rel='noreferrer' className={button}>Search Console öffnen <ExternalLink className='h-3.5 w-3.5' /></a>
          </>
        )}
        {task.kind === "zuruecksetzen" && (
          <button type='button' disabled={busy} onClick={() => void revert()} className={primaryButton}><RotateCcw className='h-4 w-4' /> Änderung zurücknehmen</button>
        )}
        {improvable && onImprove && (
          <button type='button' disabled={improveDisabled} onClick={onImprove} className={primaryButton} title='Analyse der Top 5, neuer Titel und Text, danach Erfolgskontrolle – mit Sicherung zum Zurücksetzen'>
            <Sparkles className='h-4 w-4' /> Automatisch verbessern
          </button>
        )}
        {task.kind === "titel" && !onImprove && <Link href={`${detail}#verbessern`} className={primaryButton}>Titel und Beschreibung verbessern</Link>}
        {task.kind === "vergleichen" && !onImprove && <Link href={`${detail}#verbessern`} className={primaryButton}>Mit den Top 5 vergleichen</Link>}
        {task.kind === "links" && <Link href={`${base}/citys/lokalisierung`} className={primaryButton}>Interne Links prüfen</Link>}
        {task.kind === "kannibalisierung" && <Link href={`${detail}#keywords`} className={primaryButton}>Doppelbelegung ansehen</Link>}
        {task.kind === "bewertungen" && <a href='https://business.google.com/reviews' target='_blank' rel='noreferrer' className={primaryButton}>Google-Profil öffnen <ExternalLink className='h-3.5 w-3.5' /></a>}
        {showDetailLink && <Link href={detail} className={button}>Details</Link>}
        {task.kind !== "nichts" && task.kind !== "warten" && (
          <span className='inline-flex gap-1'>
            <button type='button' disabled={busy} onClick={() => void mark("erledigt")} className={quietButton} title='Für 28 Tage ausblenden – dann zeigen neue Zahlen, ob es geholfen hat'>
              {busy ? <LoaderCircle className='h-4 w-4 animate-spin' /> : <Check className='h-4 w-4' />} Erledigt
            </button>
            <button type='button' disabled={busy} onClick={() => void mark("später")} className={quietButton} title='Für 7 Tage ausblenden'>
              <Clock className='h-4 w-4' /> Später
            </button>
          </span>
        )}
      </div>
      {message && <p role='status' className='text-sm text-slate-600'>{message}</p>}
    </div>
  );
}
