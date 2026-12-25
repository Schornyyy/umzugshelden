"use client";

import type { SeoEvent } from "@/types/seo/SeoHistory";
import { useState } from "react";
import { day, EVENT_LABELS } from "./historyUi";

/**
 * Zeitleiste der Ereignisse (eigene Änderungen, Google, Top 5, Updates). `nameOf` macht aus Pfaden
 * lesbare Seitennamen; ohne `nameOf` (Detailseite) werden keine Seiten genannt.
 */
export default function EventList({ events, nameOf, limit = 12 }: { events: SeoEvent[]; nameOf?: (path: string) => string; limit?: number }) {
  const [all, setAll] = useState(false);
  if (!events.length) return <p className='text-sm text-slate-500'>Keine Ereignisse gespeichert.</p>;
  return (
    <>
      <ul className='divide-y divide-slate-100'>
        {events.slice(0, all ? events.length : limit).map((event) => {
          const label = EVENT_LABELS[event.type] ?? { text: event.type, tone: "bg-slate-100 text-slate-700" };
          const site = event.paths.includes("*");
          return (
            <li key={event.id} className='flex flex-col gap-1 py-2.5 sm:flex-row sm:gap-3'>
              <span className='w-24 shrink-0 text-xs text-slate-500'>{day(event.at)}</span>
              <div className='min-w-0'>
                <p className='flex flex-wrap items-center gap-2'>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${label.tone}`}>{label.text}</span>
                  <strong className='font-medium text-slate-900'>{event.title}</strong>
                </p>
                <p className='mt-0.5 break-words text-xs text-slate-600'>
                  {nameOf && (site ? "Ganze Website · " : `${nameOf(event.paths[0])}${event.paths.length > 1 ? ` und ${event.paths.length - 1} weitere` : ""} · `)}
                  {!nameOf && site ? "Ganze Website · " : ""}
                  {event.detail}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
      {events.length > limit && (
        <button type='button' onClick={() => setAll(!all)} className='mt-2 text-sm font-medium text-blue-700 hover:underline'>
          {all ? "Weniger anzeigen" : `Alle ${events.length} Ereignisse anzeigen`}
        </button>
      )}
    </>
  );
}
