"use client";

import type { SeoKeywordResearch } from "@/types/seo/SeoKeywordResearch";
import type { SeoOpportunityKind, SeoOpportunitySummary } from "@/types/seo/SeoOpportunity";
import { Info, LoaderCircle, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import SeoOpportunityCard, { OPPORTUNITY_KINDS, type OpportunityHandlers } from "./SeoOpportunityCard";
import { applyConfirmText, formatClicks, formatEuro, formatNumber, Pagination } from "./SeoUi";

type KindFilter = SeoOpportunityKind | "all";
type Sort = "clicks" | "value";
const BULK_SIZES = [5, 10, 20] as const;

export default function SeoOpportunitiesPanel({
  summary,
  research,
  loading,
  handlers,
  onOpenResearch,
}: {
  summary: SeoOpportunitySummary;
  research: SeoKeywordResearch | null;
  loading: boolean;
  handlers: OpportunityHandlers;
  onOpenResearch: () => void;
}) {
  const [kind, setKind] = useState<KindFilter>("all");
  const [sort, setSort] = useState<Sort>("clicks");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [bulkSize, setBulkSize] = useState<(typeof BULK_SIZES)[number]>(10);

  const filtered = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase("de-DE");
    return summary.opportunities
      .filter((entry) => (kind === "all" || entry.kind === kind) && (!needle || `${entry.title} ${entry.path ?? ""} ${entry.evidence.map((item) => item.keyword).join(" ")}`.toLocaleLowerCase("de-DE").includes(needle)))
      .sort((left, right) => (sort === "value" ? right.valueEur - left.valueEur || right.potentialClicks - left.potentialClicks : right.potentialClicks - left.potentialClicks || right.valueEur - left.valueEur));
  }, [summary.opportunities, kind, search, sort]);

  // Sammelaktion: die wirkungsvollsten Seiten der aktuellen Ansicht, die automatisch verbessert werden können
  const bulkPages = useMemo(() => {
    const ids = filtered.flatMap((entry) => (entry.action.type === "improve" ? entry.action.pageIds : [])).slice(0, bulkSize);
    return handlers.pages.filter((page) => ids.includes(page.id));
  }, [filtered, bulkSize, handlers.pages]);

  const resetPage = () => setPage(1);
  const visible = filtered.slice((page - 1) * pageSize, page * pageSize);
  const kinds = (Object.keys(OPPORTUNITY_KINDS) as SeoOpportunityKind[]).filter((key) => summary.counts[key]);

  return (
    <section className='space-y-4'>
      <div className='rounded-xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-white p-5'>
        <h2 className='text-xl font-semibold text-emerald-950'>Chancen nach Wirkung</h2>
        <p className='mt-1 max-w-3xl text-sm text-emerald-950/80'>
          Jede Chance ist eine konkrete Maßnahme mit geschätzter Wirkung. Grundlage sind die echten Suchanfragen aus der Search Console (28 Tage) und das Suchvolumen aus Google Ads für jede Leistung in
          jedem Ort. „Klicks/Monat“ ist der Zugewinn, wenn die Seite für ihre Keywords in die Top 3 kommt; der Werbewert zeigt, was diese Klicks bei Google Ads kosten würden.
        </p>
        <div className='mt-4 flex flex-wrap gap-6'>
          <div>
            <p className='text-3xl font-bold text-emerald-800'>+{formatClicks(summary.potentialClicks)}</p>
            <p className='text-xs text-emerald-900/70'>Klicks pro Monat möglich</p>
          </div>
          <div>
            <p className='text-3xl font-bold text-slate-900'>{formatEuro(summary.valueEur)}</p>
            <p className='text-xs text-slate-600'>Werbewert pro Monat</p>
          </div>
          <div>
            <p className='text-3xl font-bold text-slate-900'>{formatNumber(summary.opportunities.length)}</p>
            <p className='text-xs text-slate-600'>Chancen</p>
          </div>
        </div>
        {!research && !loading && (
          <p className='mt-4 flex items-start gap-2 rounded-lg bg-white p-3 text-sm text-slate-700'>
            <Info className='mt-0.5 h-4 w-4 shrink-0 text-blue-600' />
            <span>
              Noch keine Keyword-Recherche: Bisher zählen nur Anfragen, für die wir schon gefunden werden.{" "}
              <button type='button' onClick={onOpenResearch} className='font-semibold text-blue-700 hover:underline'>Recherche starten</button>, um auch Keywords mit Suchvolumen ohne Sichtbarkeit zu finden.
            </span>
          </p>
        )}
      </div>

      <div className='flex flex-wrap gap-2'>
        <button
          type='button'
          onClick={() => {
            setKind("all");
            resetPage();
          }}
          className={`rounded-full border px-3 py-1.5 text-sm ${kind === "all" ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-slate-400"}`}>
          Alle <span className='opacity-70'>{summary.opportunities.length}</span>
        </button>
        {kinds.map((key) => (
          <button
            key={key}
            type='button'
            title={OPPORTUNITY_KINDS[key].hint}
            onClick={() => {
              setKind(key);
              resetPage();
            }}
            className={`rounded-full border px-3 py-1.5 text-sm ${kind === key ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-slate-400"}`}>
            {OPPORTUNITY_KINDS[key].label} <span className='opacity-70'>{summary.counts[key]}</span>
          </button>
        ))}
      </div>
      {kind !== "all" && <p className='text-sm text-slate-600'>{OPPORTUNITY_KINDS[kind].hint}</p>}

      <div className='flex flex-wrap items-center gap-3'>
        <input
          type='search'
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            resetPage();
          }}
          placeholder='Seite, Ort oder Keyword suchen …'
          className='w-full max-w-sm rounded-md border border-slate-300 px-3 py-2 text-sm'
        />
        <label className='text-sm text-slate-700'>
          Sortieren nach
          <select value={sort} onChange={(event) => setSort(event.target.value as Sort)} className='ml-2 rounded-md border border-slate-300 px-2 py-2'>
            <option value='clicks'>Mehr Klicks</option>
            <option value='value'>Werbewert</option>
          </select>
        </label>
        {bulkPages.length > 0 && (
          <div className='ml-auto flex items-center gap-2'>
            <select value={bulkSize} onChange={(event) => setBulkSize(Number(event.target.value) as (typeof BULK_SIZES)[number])} className='rounded-md border border-slate-300 px-2 py-2 text-sm' aria-label='Anzahl Seiten'>
              {BULK_SIZES.map((size) => <option key={size} value={size}>Top {size}</option>)}
            </select>
            <button
              type='button'
              disabled={handlers.improveDisabled}
              onClick={() => window.confirm(applyConfirmText(bulkPages, true, `Die ${bulkPages.length} wirkungsvollsten Seiten dieser Ansicht.`)) && handlers.onImprove(bulkPages.map((entry) => entry.id))}
              className='inline-flex items-center gap-2 rounded-md bg-violet-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50'>
              <Sparkles className='h-4 w-4' /> {bulkPages.length} Seiten verbessern
            </button>
          </div>
        )}
      </div>

      {loading && !summary.opportunities.length ? (
        <p className='flex items-center gap-2 text-sm text-slate-500'><LoaderCircle className='h-4 w-4 animate-spin' /> Daten werden geladen …</p>
      ) : filtered.length ? (
        <>
          <ul className='space-y-3'>
            {visible.map((opportunity, index) => (
              <SeoOpportunityCard key={opportunity.id} opportunity={opportunity} handlers={handlers} rank={(page - 1) * pageSize + index + 1} />
            ))}
          </ul>
          <Pagination
            page={page}
            pageSize={pageSize}
            total={filtered.length}
            onPage={setPage}
            onPageSize={(size) => {
              setPageSize(size);
              resetPage();
            }}
          />
        </>
      ) : (
        <p className='rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-sm text-slate-600'>Keine Chancen für diesen Filter.</p>
      )}
    </section>
  );
}
