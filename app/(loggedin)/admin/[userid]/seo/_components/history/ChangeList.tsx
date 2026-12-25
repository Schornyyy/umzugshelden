"use client";

import { seoPageName } from "@/lib/seoCenterLabels";
import type { OverviewRow } from "@/types/seo/SeoHistory";
import Link from "next/link";
import { useState } from "react";
import { num, place } from "./historyUi";
import VerdictBadge from "./VerdictBadge";

export type ChangeSpan = "week" | "month";

/** Werte einer Zeile für 7 oder 28 Tage. */
export const spanValues = (row: OverviewRow, span: ChangeSpan) =>
  span === "week" ? { verdict: row.weekVerdict, basis: row.weekBasis, ...row.week } : { verdict: row.verdict, basis: row.basis, current: row.current, previous: row.previous };

const UP = ["gestiegen", "neu"];
const DOWN = ["gefallen", "verschwunden"];

/** Gewinner bzw. Verlierer, die Seiten mit den meisten Anzeigen zuerst. */
export function movers(rows: OverviewRow[], direction: "up" | "down", span: ChangeSpan) {
  const weight = (row: OverviewRow) => spanValues(row, span).current.impressions + spanValues(row, span).previous.impressions;
  return rows.filter((row) => (direction === "up" ? UP : DOWN).includes(spanValues(row, span).verdict)).sort((left, right) => weight(right) - weight(left));
}

/** Liste „besser/schlechter geworden“ mit Name, Urteil, Zahlen vorher → nachher und Ursache. */
export default function ChangeList({ rows, span, userId, limit = 8, empty = "Keine deutliche Veränderung." }: { rows: OverviewRow[]; span: ChangeSpan; userId: string; limit?: number; empty?: string }) {
  const [all, setAll] = useState(false);
  if (!rows.length) return <p className='text-sm text-slate-500'>{empty}</p>;
  return (
    <>
      <ul className='divide-y divide-slate-100'>
        {rows.slice(0, all ? rows.length : limit).map((row) => {
          const values = spanValues(row, span);
          return (
            <li key={row.pageId} className='py-2.5'>
              <div className='flex flex-wrap items-center justify-between gap-2'>
                <Link href={`/admin/${encodeURIComponent(userId)}/seo/${row.pageId}`} className='min-w-0 font-medium text-blue-800 hover:underline' title={row.path}>
                  {seoPageName(row)}
                </Link>
                <VerdictBadge verdict={values.verdict} basis={values.basis} />
              </div>
              <p className='mt-0.5 text-xs text-slate-600'>
                Platz {place(values.previous.position)} → <strong>{place(values.current.position)}</strong> · gezeigt {num(values.previous.impressions)} → {num(values.current.impressions)} · Klicks{" "}
                {num(values.previous.clicks)} → {num(values.current.clicks)}
              </p>
              {row.cause && <p className='mt-0.5 text-xs text-slate-500'>Warum: {row.cause}</p>}
            </li>
          );
        })}
      </ul>
      {rows.length > limit && (
        <button type='button' onClick={() => setAll(!all)} className='mt-2 text-sm font-medium text-blue-700 hover:underline'>
          {all ? "Weniger anzeigen" : `Alle ${rows.length} anzeigen`}
        </button>
      )}
    </>
  );
}
