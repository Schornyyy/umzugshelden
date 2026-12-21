"use client";

import { rankLabel, scoreTone, SEO_PAGE_TYPE_LABELS } from "@/lib/seoCenterLabels";
import type { SeoCenterPage, SeoPageType } from "@/types/seo/SeoCenter";
import { ArrowDown, ArrowUp, Check, LoaderCircle, Pencil, Sparkles } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { isMoneyPage } from "@/lib/seoIntent";
import { rankDrop } from "@/lib/seoMoneyLoopPlan";
import { googlePosition, unreadByGoogle } from "@/lib/seoPageDiagnosis";
import { applyConfirmText, formatClicks, formatNumber, Pagination } from "./SeoUi";

type SortKey = "potential" | "volume" | "path" | "score" | "rank" | "issues" | "clicks" | "impressions";
/** Chance einer Seite (aus dem Tab „Chancen“) und ihr Suchvolumen laut Keyword-Recherche. */
export type PagePotential = { clicks: number; valueEur: number; summary: string; volume: number };
type TypeFilter = SeoPageType | "all" | "money";
type Condition = "all" | "potential" | "demand" | "weak" | "improvable" | "notIndexed" | "unread" | "notTop10" | "lostRank" | "noClicks" | "unaudited";

/** Zustand einer Seite – woran sie verbessert werden sollte. */
const CONDITIONS: Array<{ key: Condition; label: string; test: (page: SeoCenterPage, potential?: PagePotential) => boolean }> = [
  { key: "all", label: "Jeder Zustand", test: () => true },
  { key: "potential", label: "Mit Potenzial (mind. 1 Klick/Monat)", test: (_page, potential) => (potential?.clicks ?? 0) >= 1 },
  // Größter Hebel: Es wird schon gesucht (Impressionen), aber wir stehen nicht oben
  {
    key: "demand",
    label: "Nachfrage, aber nicht Top 3",
    test: (page) => (page.gsc?.impressions ?? 0) >= 10 && (page.gsc?.position ?? 100) > 3,
  },
  { key: "weak", label: "Schwach (Score unter 70)", test: (page) => page.score !== null && page.score < 70 },
  { key: "improvable", label: "Ausbaufähig (Score unter 80)", test: (page) => page.score !== null && page.score < 80 },
  { key: "notIndexed", label: "Nicht im Google-Index", test: (page) => page.index?.indexed === false },
  { key: "unread", label: "Änderung von Google noch nicht gelesen", test: (page) => Boolean(page.index?.indexed && unreadByGoogle(page.index)) },
  { key: "notTop10", label: "Nicht in den Top 10", test: (page) => Boolean(page.gsc || page.rankCheckedAt) && (googlePosition(page).value ?? 100) > 10 },
  { key: "lostRank", label: "Position verloren (3+ Plätze)", test: (page) => (rankDrop(page.rankHistory) ?? 0) >= 3 },
  { key: "noClicks", label: "Impressionen, aber keine Klicks", test: (page) => (page.gsc?.impressions ?? 0) >= 20 && (page.gsc?.clicks ?? 0) === 0 },
  { key: "unaudited", label: "Noch nie analysiert", test: (page) => !page.lastAuditId },
];

/** Schnellauswahl: häufige Kombinationen aus Seitentyp, Zustand und Sortierung. */
const PRESETS: Array<{ label: string; type: TypeFilter; condition: Condition; sort: SortKey }> = [
  { label: "Größtes Potenzial", type: "money", condition: "potential", sort: "potential" },
  { label: "Money Pages mit Nachfrage, nicht Top 3", type: "money", condition: "demand", sort: "impressions" },
  { label: "Money Pages nicht im Google-Index", type: "money", condition: "notIndexed", sort: "volume" },
  { label: "Schwache Money Pages", type: "money", condition: "weak", sort: "score" },
  { label: "Money Pages mit Positionsverlust", type: "money", condition: "lostRank", sort: "impressions" },
  { label: "Money Pages ohne Klicks", type: "money", condition: "noClicks", sort: "impressions" },
  { label: "Nie analysierte Money Pages", type: "money", condition: "unaudited", sort: "impressions" },
];

const matchesType = (page: SeoCenterPage, type: TypeFilter) => type === "all" || (type === "money" ? isMoneyPage(page) : page.pageType === type);
const conditionTest = (condition: Condition) => CONDITIONS.find((entry) => entry.key === condition)!.test;

function IndexCell({ page }: { page: SeoCenterPage }) {
  if (!page.index) return <span className='text-slate-400'>–</span>;
  const unread = unreadByGoogle(page.index);
  if (!page.index.indexed) return <span className='font-semibold text-red-700' title={page.index.coverage}>fehlt</span>;
  return unread ? <span className='text-amber-700' title={unread}>alte Fassung</span> : <span className='text-emerald-700'>aktuell</span>;
}

function RankTrend({ page }: { page: SeoCenterPage }) {
  const ranks = page.rankHistory.map((entry) => entry.rank ?? 11);
  if (ranks.length < 2) return null;
  const change = ranks[ranks.length - 2] - ranks[ranks.length - 1];
  if (!change) return null;
  return change > 0 ? (
    <ArrowUp className='inline h-3.5 w-3.5 text-emerald-600' aria-label='verbessert' />
  ) : (
    <ArrowDown className='inline h-3.5 w-3.5 text-red-600' aria-label='verschlechtert' />
  );
}

function KeywordCell({ page, onSave }: { page: SeoCenterPage; onSave: (keyword: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(page.keyword);
  if (!editing) {
    return (
      <button type='button' onClick={() => setEditing(true)} className='group inline-flex items-center gap-1 text-left'>
        <span>{page.keyword || <em className='text-slate-400'>kein Keyword</em>}</span>
        <Pencil className='h-3 w-3 text-slate-400 opacity-0 group-hover:opacity-100' />
        {page.keywordSource === "ai" && <span className='rounded bg-violet-50 px-1 text-[10px] text-violet-700'>KI</span>}
        {page.keywordSource === "autopilot" && <span className='rounded bg-emerald-50 px-1 text-[10px] text-emerald-700' title='Vom Autopiloten gegen Kannibalisierung gesetzt'>Autopilot</span>}
      </button>
    );
  }
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSave(value);
        setEditing(false);
      }}
      className='flex gap-1'>
      <input autoFocus value={value} onChange={(event) => setValue(event.target.value)} className='w-48 rounded border border-slate-300 px-2 py-1 text-sm' />
      <button type='submit' aria-label='Speichern' className='rounded bg-slate-900 px-2 text-white'><Check className='h-3.5 w-3.5' /></button>
    </form>
  );
}

export default function SeoPagesTable({
  pages,
  potential,
  userId,
  applyDisabled,
  applying,
  onSaveKeyword,
  onApply,
}: {
  pages: SeoCenterPage[];
  potential: Map<string, PagePotential>;
  userId: string;
  applyDisabled: boolean;
  applying: boolean;
  onSaveKeyword: (pageId: string, keyword: string) => void;
  onApply: (pageIds: string[], forceAudit: boolean) => void;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // Standard: Money Pages – Seiten, die direkt Anfragen bringen
  const [type, setTypeState] = useState<TypeFilter>("money");
  const [condition, setConditionState] = useState<Condition>("all");
  const [search, setSearchState] = useState("");
  const [sort, setSort] = useState<SortKey>("potential");
  const [pageNumber, setPageNumber] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  // Neu analysieren: auch Seiten verbessern, deren letzte Analyse schon umgesetzt ist
  const [forceAudit, setForceAudit] = useState(true);

  // Jeder Filterwechsel beginnt wieder auf Seite 1 und leert die Auswahl –
  // sonst würden Seiten verbessert, die gar nicht mehr in der Liste stehen
  const resetView = () => {
    setPageNumber(1);
    setSelected(new Set());
  };
  const setType = (value: TypeFilter) => {
    setTypeState(value);
    resetView();
  };
  const setCondition = (value: Condition) => {
    setConditionState(value);
    resetView();
  };
  const setSearch = (value: string) => {
    setSearchState(value);
    resetView();
  };

  const presetCounts = useMemo(
    () => PRESETS.map((preset) => pages.filter((page) => page.inSitemap && matchesType(page, preset.type) && conditionTest(preset.condition)(page, potential.get(page.id))).length),
    [pages, potential],
  );

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    const test = conditionTest(condition);
    return pages
      .filter((page) => page.inSitemap && matchesType(page, type) && test(page, potential.get(page.id)))
      .filter((page) => !term || `${page.path} ${page.keyword}`.toLowerCase().includes(term))
      .sort((left, right) => {
        if (sort === "potential") return (potential.get(right.id)?.clicks ?? 0) - (potential.get(left.id)?.clicks ?? 0) || (left.score ?? 999) - (right.score ?? 999);
        if (sort === "volume") return (potential.get(right.id)?.volume ?? 0) - (potential.get(left.id)?.volume ?? 0);
        if (sort === "path") return left.path.localeCompare(right.path, "de");
        if (sort === "rank") return (googlePosition(left).value ?? 999) - (googlePosition(right).value ?? 999);
        if (sort === "issues") return right.openIssues - left.openIssues;
        if (sort === "clicks") return (right.gsc?.clicks ?? -1) - (left.gsc?.clicks ?? -1);
        if (sort === "impressions") return (right.gsc?.impressions ?? -1) - (left.gsc?.impressions ?? -1);
        return (left.score ?? 999) - (right.score ?? 999);
      });
  }, [condition, pages, potential, search, sort, type]);

  const lastPage = Math.max(1, Math.ceil(rows.length / pageSize));
  const currentPage = Math.min(pageNumber, lastPage);
  const visible = rows.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const selectable = (page: SeoCenterPage) => page.editable && Boolean(page.keyword);
  const filteredSelectable = rows.filter(selectable);
  // Nur ausgewählte Seiten, die im aktuellen Filter stehen
  const selectedPages = filteredSelectable.filter((page) => selected.has(page.id));
  const visibleSelectable = visible.filter(selectable);
  const allVisibleSelected = visibleSelectable.length > 0 && visibleSelectable.every((page) => selected.has(page.id));
  const toggle = (ids: string[], on: boolean) =>
    setSelected((current) => {
      const next = new Set(current);
      ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
      return next;
    });

  return (
    <section className='rounded-xl border border-slate-200 bg-white p-5 shadow-sm'>
      <div className='flex flex-wrap items-center gap-3'>
        <h2 className='mr-auto text-lg font-semibold text-slate-950'>{type === "money" ? "Money Pages" : "Seiten"} ({rows.length})</h2>
        <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder='Pfad oder Keyword suchen' className='rounded-md border border-slate-300 px-3 py-1.5 text-sm' />
        <select value={type} onChange={(event) => setType(event.target.value as TypeFilter)} className='rounded-md border border-slate-300 px-2 py-1.5 text-sm'>
          <option value='money'>Money Pages (Kaufabsicht)</option>
          <option value='all'>Alle Typen</option>
          {(Object.keys(SEO_PAGE_TYPE_LABELS) as SeoPageType[]).map((key) => <option key={key} value={key}>{SEO_PAGE_TYPE_LABELS[key]}</option>)}
        </select>
        <select value={condition} onChange={(event) => setCondition(event.target.value as Condition)} aria-label='Zustand' className='rounded-md border border-slate-300 px-2 py-1.5 text-sm'>
          {CONDITIONS.map((entry) => <option key={entry.key} value={entry.key}>{entry.label}</option>)}
        </select>
        <select value={sort} onChange={(event) => setSort(event.target.value as SortKey)} className='rounded-md border border-slate-300 px-2 py-1.5 text-sm'>
          <option value='potential'>Größtes Potenzial zuerst</option>
          <option value='volume'>Meiste Suchen (Recherche)</option>
          <option value='score'>Schlechtester Score zuerst</option>
          <option value='rank'>Beste Position zuerst</option>
          <option value='issues'>Meiste offene Punkte</option>
          <option value='clicks'>Meiste Klicks (Google)</option>
          <option value='impressions'>Meiste Impressionen (Google)</option>
          <option value='path'>Pfad</option>
        </select>
      </div>

      <div className='mt-3 flex flex-wrap gap-2 text-xs'>
        <span className='self-center font-medium text-slate-500'>Schnellauswahl:</span>
        {PRESETS.map((preset, index) => {
          const active = type === preset.type && condition === preset.condition;
          if (!presetCounts[index] && !active) return null;
          return (
            <button
              key={preset.label}
              type='button'
              onClick={() => {
                setType(preset.type);
                setCondition(active ? "all" : preset.condition);
                if (!active) setSort(preset.sort);
              }}
              className={`rounded-full border px-3 py-1 font-medium ${active ? "border-violet-600 bg-violet-600 text-white" : "border-slate-300 bg-white text-slate-700 hover:border-violet-400"}`}>
              {preset.label} ({presetCounts[index]})
            </button>
          );
        })}
      </div>

      <div className='mt-4 flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-3 text-sm'>
        <span className='mr-1 font-medium text-slate-800'>{selectedPages.length} ausgewählt</span>
        <button type='button' onClick={() => toggle(visibleSelectable.map((page) => page.id), true)} className='rounded-md border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700'>
          Diese Tabellenseite ({visibleSelectable.length})
        </button>
        <button type='button' onClick={() => toggle(filteredSelectable.map((page) => page.id), true)} className='rounded-md border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700'>
          Alle gefilterten ({filteredSelectable.length})
        </button>
        {selectedPages.length > 0 && (
          <button type='button' onClick={() => setSelected(new Set())} className='rounded-md px-3 py-1.5 font-medium text-slate-600 hover:underline'>
            Auswahl leeren
          </button>
        )}
        <label className='ml-auto inline-flex items-center gap-2 text-slate-700' title='Ohne Haken werden Seiten übersprungen, deren letzte Analyse schon umgesetzt ist'>
          <input type='checkbox' checked={forceAudit} onChange={(event) => setForceAudit(event.target.checked)} className='h-4 w-4' />
          neu analysieren (auch bereits überarbeitete Seiten)
        </label>
        <button
          type='button'
          disabled={applyDisabled || selectedPages.length === 0}
          onClick={() => {
            if (window.confirm(applyConfirmText(selectedPages, forceAudit))) {
              onApply(selectedPages.map((page) => page.id), forceAudit);
              setSelected(new Set());
            }
          }}
          className='inline-flex items-center gap-2 rounded-md bg-violet-700 px-4 py-2 font-semibold text-white disabled:opacity-50'>
          {applying ? <LoaderCircle className='h-4 w-4 animate-spin' /> : <Sparkles className='h-4 w-4' />}
          Ausgewählte verbessern
        </button>
      </div>
      <div className='mt-4'>
        <Pagination page={currentPage} pageSize={pageSize} total={rows.length} onPage={setPageNumber} onPageSize={(size) => { setPageSize(size); setPageNumber(1); }} />
      </div>
      <div className='mt-3 overflow-x-auto'>
        <table className='w-full min-w-[1280px] text-left text-sm'>
          <thead className='text-xs uppercase text-slate-500'>
            <tr>
              <th className='py-2 pr-2'>
                <input
                  type='checkbox'
                  aria-label='Alle Seiten dieser Tabellenseite auswählen'
                  title={`Nur diese Tabellenseite (${visibleSelectable.length}) – für alle gefilterten den Button oben nutzen`}
                  checked={allVisibleSelected}
                  onChange={(event) => toggle(visibleSelectable.map((page) => page.id), event.target.checked)}
                  className='h-4 w-4'
                />
              </th>
              <th className='py-2 pr-3'>Seite</th>
              <th className='py-2 pr-3'>Keyword</th>
              <th className='py-2 pr-3' title='Geschätzte Mehr-Klicks pro Monat in den Top 3 (Tab „Chancen“)'>Potenzial</th>
              <th className='py-2 pr-3' title='Suchen pro Monat für die Keywords dieser Seite (Keyword-Recherche)'>Suchen/Monat</th>
              <th className='py-2 pr-3' title='Ø Platz laut Search Console, letzte 30 Tage'>Platz (GSC)</th>
              <th className='py-2 pr-3' title='Einzelne Google-Suche aus Sicht des Ortes (DataForSEO)'>SERP-Test</th>
              <th className='py-2 pr-3' title='URL-Prüfung der Search Console'>Google-Index</th>
              <th className='py-2 pr-3'>Score</th>
              <th className='py-2 pr-3'>Offen</th>
              <th className='py-2 pr-3' title='Google Search Console, letzte 30 Tage'>Klicks</th>
              <th className='py-2 pr-3' title='Google Search Console, letzte 30 Tage'>Impr.</th>
              <th className='py-2'>Analyse</th>
            </tr>
          </thead>
          <tbody className='divide-y divide-slate-100'>
            {visible.map((page) => (
              <tr key={page.id} className={selected.has(page.id) ? "bg-violet-50/60" : undefined}>
                <td className='py-2 pr-2'>
                  <input
                    type='checkbox'
                    aria-label={`${page.path} auswählen`}
                    disabled={!selectable(page)}
                    title={selectable(page) ? undefined : "Liegt im Code – nicht automatisch änderbar"}
                    checked={selected.has(page.id)}
                    onChange={(event) => toggle([page.id], event.target.checked)}
                    className='h-4 w-4'
                  />
                </td>
                <td className='py-2 pr-3'>
                  <Link href={`/admin/${encodeURIComponent(userId)}/seo/${page.id}`} className='font-medium text-blue-700 hover:underline'>{page.path}</Link>
                  <span className='block text-xs text-slate-500'>{SEO_PAGE_TYPE_LABELS[page.pageType]}</span>
                </td>
                <td className='py-2 pr-3'><KeywordCell page={page} onSave={(keyword) => onSaveKeyword(page.id, keyword)} /></td>
                <td className='py-2 pr-3' title={potential.get(page.id)?.summary}>
                  {potential.get(page.id)?.clicks ? <span className='font-semibold text-emerald-700'>+{formatClicks(potential.get(page.id)!.clicks)}</span> : <span className='text-slate-400'>–</span>}
                </td>
                <td className='py-2 pr-3'>{potential.get(page.id)?.volume ? formatNumber(potential.get(page.id)!.volume) : <span className='text-slate-400'>–</span>}</td>
                <td className='py-2 pr-3 font-semibold'>{page.gsc?.impressions ? rankLabel(page.gsc.position) : "–"}</td>
                <td className='py-2 pr-3 text-slate-600'>{rankLabel(page.rank)} <RankTrend page={page} /></td>
                <td className='py-2 pr-3'><IndexCell page={page} /></td>
                <td className={`py-2 pr-3 font-semibold ${scoreTone(page.score)}`}>{page.score ?? "–"}</td>
                <td className='py-2 pr-3'>{page.lastAuditId ? page.openIssues : "–"}</td>
                <td className='py-2 pr-3'>{page.gsc ? page.gsc.clicks.toLocaleString("de-DE") : "–"}</td>
                <td className='py-2 pr-3'>{page.gsc ? page.gsc.impressions.toLocaleString("de-DE") : "–"}</td>
                <td className='py-2 text-xs text-slate-500'>{page.lastAuditAt ? new Date(page.lastAuditAt).toLocaleDateString("de-DE") : "noch nie"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className='py-6 text-center text-sm text-slate-500'>Keine Seiten für diese Filter.</p>}
      </div>
      {rows.length > pageSize && (
        <div className='mt-3'>
          <Pagination page={currentPage} pageSize={pageSize} total={rows.length} onPage={setPageNumber} onPageSize={(size) => { setPageSize(size); setPageNumber(1); }} />
        </div>
      )}
    </section>
  );
}
