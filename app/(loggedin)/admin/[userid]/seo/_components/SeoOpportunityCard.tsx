"use client";

import type { CityServiceKey } from "@/types/city/CityServicePage";
import type { SeoCenterPage, SeoCenterRun } from "@/types/seo/SeoCenter";
import type { SeoOpportunity, SeoOpportunityKind } from "@/types/seo/SeoOpportunity";
import { ArrowRight, ChevronDown, ChevronUp, ExternalLink, FilePlus2, LoaderCircle, Sparkles, Wrench } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { applyConfirmText, formatClicks, formatDecimal, formatEuro, formatNumber, RunState } from "./SeoUi";

/** Bezeichnung, Erklärung und Farbe je Art der Chance. */
export const OPPORTUNITY_KINDS: Record<SeoOpportunityKind, { label: string; hint: string; tone: string }> = {
  lost: { label: "Ranking verloren", hint: "Eine Anfrage mit Kaufabsicht ist deutlich abgerutscht – schnell handeln, bevor Anfragen ausbleiben.", tone: "bg-red-100 text-red-800" },
  striking: { label: "Knapp vor Top 3", hint: "Wir stehen schon auf Platz 4–20. Hier bringt eine Überarbeitung am schnellsten mehr Klicks.", tone: "bg-amber-100 text-amber-900" },
  ctr: { label: "Klickrate zu niedrig", hint: "Gute Position, aber kaum Klicks – Title und Description müssen überzeugender werden.", tone: "bg-orange-100 text-orange-900" },
  cannibal: { label: "Falsche Seite rankt", hint: "Eine andere eigene Seite bekommt die Anfrage. Die zuständige Seite stärken, damit sie übernimmt.", tone: "bg-fuchsia-100 text-fuchsia-900" },
  demand: { label: "Gesucht, aber unsichtbar", hint: "Für diese Keywords gibt es echtes Suchvolumen, Google zeigt die Seite aber noch nicht.", tone: "bg-sky-100 text-sky-900" },
  weak: { label: "Schwache Seite", hint: "Die Seite ist inhaltlich schwächer als die Konkurrenz.", tone: "bg-slate-200 text-slate-800" },
  newTopic: { label: "Neues Thema", hint: "Eine angebotene Leistung wird gesucht, aber es gibt keine eigenen Seiten dafür.", tone: "bg-emerald-100 text-emerald-900" },
  gap: { label: "Ohne passende Seite", hint: "Suchanfragen, für die keine Seite zuständig ist.", tone: "bg-slate-100 text-slate-700" },
};

export function OpportunityKindBadge({ kind }: { kind: SeoOpportunityKind }) {
  const meta = OPPORTUNITY_KINDS[kind];
  return <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${meta.tone}`} title={meta.hint}>{meta.label}</span>;
}

export type OpportunityHandlers = {
  userId: string;
  pages: SeoCenterPage[];
  run: SeoCenterRun | null;
  /** Von Hand angestoßene Seiten (für „wartet“). */
  requested: ReadonlySet<string>;
  improveDisabled: boolean;
  landingBusy: string | null;
  onImprove: (pageIds: string[]) => void;
  onLanding: (keyword: string, serviceKey: CityServiceKey) => void;
  onViewGaps: () => void;
};

function OpportunityAction({ opportunity, handlers }: { opportunity: SeoOpportunity; handlers: OpportunityHandlers }) {
  const { action } = opportunity;
  const primary = "inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-2 text-sm font-semibold disabled:opacity-50";
  if (action.type === "improve") {
    const targets = handlers.pages.filter((page) => action.pageIds.includes(page.id));
    return (
      <div className='flex flex-col items-end gap-1'>
        <button
          type='button'
          disabled={handlers.improveDisabled || !targets.length}
          onClick={() => window.confirm(applyConfirmText(targets, true, `Anlass: ${opportunity.summary}`)) && handlers.onImprove(action.pageIds)}
          className={`${primary} bg-violet-700 text-white hover:bg-violet-800`}>
          <Sparkles className='h-4 w-4' /> Seite verbessern
        </button>
        {action.pageIds[0] && <RunState run={handlers.run} requested={handlers.requested} pageId={action.pageIds[0]} userId={handlers.userId} />}
      </div>
    );
  }
  if (action.type === "landing") {
    const busy = handlers.landingBusy === `landing:${action.keyword}`;
    return (
      <button
        type='button'
        disabled={handlers.landingBusy !== null}
        onClick={() =>
          window.confirm(
            `Landingpages „${action.keyword} <Ort>“ für alle Orte anlegen?\n\nDie KI recherchiert das Thema und erstellt je Ort eine eigene Seite. Die Seiten sind erst nach deiner Freigabe unter Page-Builder → Landingpages öffentlich. Kosten: KI-Erstellung je Ort.`,
          ) && handlers.onLanding(action.keyword, action.serviceKey)
        }
        className={`${primary} bg-emerald-700 text-white hover:bg-emerald-800`}>
        {busy ? <LoaderCircle className='h-4 w-4 animate-spin' /> : <FilePlus2 className='h-4 w-4' />} Landingpages anlegen
      </button>
    );
  }
  if (action.type === "view") {
    return (
      <button type='button' onClick={handlers.onViewGaps} className={`${primary} border border-slate-300 bg-white text-slate-800 hover:bg-slate-50`}>
        Anfragen ansehen <ArrowRight className='h-4 w-4' />
      </button>
    );
  }
  return (
    <span className='inline-flex max-w-56 items-start gap-1.5 text-xs text-slate-500' title={action.hint}>
      <Wrench className='mt-0.5 h-3.5 w-3.5 shrink-0' /> Seite liegt im Code – von Hand anpassen
    </span>
  );
}

function EvidenceTable({ opportunity }: { opportunity: SeoOpportunity }) {
  return (
    <table className='mt-3 w-full text-sm'>
      <thead className='text-xs uppercase text-slate-500'>
        <tr>
          <th className='py-1 text-left font-semibold'>Keyword</th>
          <th className='py-1 text-right font-semibold' title='Suchen pro Monat laut Google Ads'>Suchen/Monat</th>
          <th className='py-1 text-right font-semibold' title='Impressionen der letzten 28 Tage (Search Console)'>Impr.</th>
          <th className='py-1 text-right font-semibold'>Klicks</th>
          <th className='py-1 text-right font-semibold'>Position</th>
          <th className='py-1 text-right font-semibold' title='Klickpreis bei Google Ads'>CPC</th>
        </tr>
      </thead>
      <tbody className='divide-y divide-slate-100'>
        {opportunity.evidence.map((entry) => (
          <tr key={entry.keyword}>
            <td className='py-1.5 pr-2'>{entry.keyword}</td>
            <td className='py-1.5 text-right'>{entry.volume === null ? "–" : formatNumber(entry.volume)}</td>
            <td className='py-1.5 text-right'>{formatNumber(entry.impressions)}</td>
            <td className='py-1.5 text-right'>{formatNumber(entry.clicks)}</td>
            <td className='py-1.5 text-right'>
              {entry.position === null ? <span className='text-slate-400'>nicht sichtbar</span> : formatDecimal(entry.position)}
              {entry.previousPosition !== null && entry.position !== entry.previousPosition && <span className='ml-1 text-xs text-slate-400'>vorher {formatDecimal(entry.previousPosition)}</span>}
            </td>
            <td className='py-1.5 text-right'>{entry.cpc === null ? "–" : `${entry.cpc.toLocaleString("de-DE", { minimumFractionDigits: 2 })} €`}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Eine Chance mit Begründung, geschätzter Wirkung, Daten und Aktion. */
export default function SeoOpportunityCard({ opportunity, handlers, rank, compact = false }: { opportunity: SeoOpportunity; handlers: OpportunityHandlers; rank?: number; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <li className='rounded-xl border border-slate-200 bg-white p-4 shadow-sm'>
      <div className='flex flex-wrap items-start gap-4'>
        {rank !== undefined && <span className='flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-900 text-sm font-bold text-white'>{rank}</span>}
        <div className='min-w-0 flex-1'>
          <div className='flex flex-wrap items-center gap-2'>
            <OpportunityKindBadge kind={opportunity.kind} />
            <h3 className='font-semibold text-slate-950'>{opportunity.title}</h3>
            {opportunity.path && opportunity.pageId && (
              <Link href={`/admin/${encodeURIComponent(handlers.userId)}/seo/${opportunity.pageId}`} className='truncate text-sm text-blue-700 hover:underline' title='Analyse der Seite öffnen'>
                {opportunity.path}
              </Link>
            )}
            {opportunity.path && (
              <a href={opportunity.path} target='_blank' rel='noreferrer' className='text-slate-400 hover:text-slate-700' title='Seite öffnen'>
                <ExternalLink className='h-3.5 w-3.5' />
              </a>
            )}
          </div>
          <p className='mt-1 text-sm text-slate-700'>{opportunity.summary}</p>
          {!compact && opportunity.reasons.length > 1 && (
            <ul className='mt-1 space-y-0.5 text-sm text-slate-600'>
              {opportunity.reasons.slice(1).map((reason) => (
                <li key={reason.text}>· {reason.text}</li>
              ))}
            </ul>
          )}
        </div>
        <div className='flex shrink-0 items-start gap-5'>
          <div className='text-right'>
            <p className='text-lg font-bold text-emerald-700'>+{formatClicks(opportunity.potentialClicks)}</p>
            <p className='text-xs text-slate-500'>Klicks/Monat</p>
          </div>
          {opportunity.valueEur > 0 && (
            <div className='text-right' title='So viel würden diese Klicks bei Google Ads kosten'>
              <p className='text-lg font-bold text-slate-900'>{formatEuro(opportunity.valueEur)}</p>
              <p className='text-xs text-slate-500'>Werbewert/Monat</p>
            </div>
          )}
          <OpportunityAction opportunity={opportunity} handlers={handlers} />
        </div>
      </div>
      {opportunity.evidence.length > 0 && (
        <>
          <button type='button' onClick={() => setOpen((value) => !value)} className='mt-2 inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800'>
            {open ? <ChevronUp className='h-3.5 w-3.5' /> : <ChevronDown className='h-3.5 w-3.5' />}
            {open ? "Daten ausblenden" : `Daten zu ${opportunity.evidence.length} Keywords`}
          </button>
          {open && <EvidenceTable opportunity={opportunity} />}
        </>
      )}
    </li>
  );
}
