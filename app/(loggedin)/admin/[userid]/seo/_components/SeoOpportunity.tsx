"use client";

import type { CityServiceKey } from "@/types/city/CityServicePage";
import type { SeoCenterPage, SeoCenterRun } from "@/types/seo/SeoCenter";
import type { SeoOpportunity, SeoOpportunityKind } from "@/types/seo/SeoOpportunity";
import { ArrowRight, FilePlus2, LoaderCircle, Sparkles, Wrench } from "lucide-react";
import { applyConfirmText, formatDecimal, formatNumber, RunState } from "./SeoUi";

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

/** Knopf zu einer Chance: Seite verbessern, Landingpages anlegen oder Anfragen ansehen. */
export function OpportunityAction({ opportunity, handlers }: { opportunity: SeoOpportunity; handlers: OpportunityHandlers }) {
  const { action } = opportunity;
  const primary = "inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-2 text-sm font-semibold disabled:opacity-50";
  if (action.type === "improve") {
    const targets = handlers.pages.filter((page) => action.pageIds.includes(page.id));
    return (
      <div className='flex flex-col items-start gap-1'>
        <button
          type='button'
          disabled={handlers.improveDisabled || !targets.length}
          onClick={() => window.confirm(applyConfirmText(targets, true, `Anlass: ${opportunity.summary}`)) && handlers.onImprove(action.pageIds)}
          className={`${primary} bg-blue-700 text-white hover:bg-blue-800`}>
          <Sparkles className='h-4 w-4' /> Automatisch verbessern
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

/** Keyword-Daten hinter einer Chance (Suchvolumen, Search Console, Klickpreis). */
export function EvidenceTable({ opportunity }: { opportunity: SeoOpportunity }) {
  return (
    <table className='mt-3 w-full text-sm'>
      <thead className='text-xs uppercase text-slate-500'>
        <tr>
          <th className='py-1 text-left font-semibold'>Keyword</th>
          <th className='py-1 text-right font-semibold' title='Suchen pro Monat laut Google Ads'>Suchen/Monat</th>
          <th className='py-1 text-right font-semibold' title='Wie oft gezeigt, letzte 28 Tage (Search Console)'>gezeigt</th>
          <th className='py-1 text-right font-semibold'>Klicks</th>
          <th className='py-1 text-right font-semibold'>Platz</th>
          <th className='py-1 text-right font-semibold' title='Was ein Klick bei Google Ads kostet'>Klickpreis</th>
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
