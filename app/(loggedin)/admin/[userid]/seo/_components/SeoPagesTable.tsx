"use client";

import { rankLabel, scoreTone, SEO_PAGE_TYPE_LABELS, seoPageName } from "@/lib/seoCenterLabels";
import { isMoneyPage } from "@/lib/seoIntent";
import { rankDrop } from "@/lib/seoMoneyLoopPlan";
import { googlePosition, unreadByGoogle } from "@/lib/seoPageDiagnosis";
import type { SeoCenterPage, SeoPageType } from "@/types/seo/SeoCenter";
import type { OverviewRow } from "@/types/seo/SeoHistory";
import { Check, Columns3, LoaderCircle, Pencil, SlidersHorizontal, Sparkles } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { place } from "./history/historyUi";
import VerdictBadge from "./history/VerdictBadge";
import { applyConfirmText, formatClicks, formatNumber, Pagination } from "./SeoUi";

type SortKey = "important" | "potential" | "volume" | "name" | "score" | "rank" | "clicks" | "impressions";
/** Potenzial einer Seite (geschätzte Mehr-Klicks) und ihr Suchvolumen laut Keyword-Recherche. */
export type PagePotential = { clicks: number; valueEur: number; summary: string; volume: number };
type TypeFilter = SeoPageType | "all" | "money";
type Condition =
  | "all"
  | "todo"
  | "worse"
  | "better"
  | "notIndexed"
  | "waiting"
  | "potential"
  | "demand"
  | "weak"
  | "notTop10"
  | "lostRank"
  | "noClicks"
  | "unaudited";
type Context = { potential?: PagePotential; row?: OverviewRow };

const isOpenTask = (row?: OverviewRow) => Boolean(row?.task && row.task.kind !== "nichts" && row.task.kind !== "warten");

/** Zustand einer Seite – woran sie verbessert werden sollte. */
const CONDITIONS: Array<{ key: Condition; label: string; test: (page: SeoCenterPage, context: Context) => boolean }> = [
  { key: "all", label: "Jeder Zustand", test: () => true },
  { key: "todo", label: "Mit offener Aufgabe", test: (_page, { row }) => isOpenTask(row) },
  { key: "worse", label: "Schlechter geworden (28 Tage)", test: (_page, { row }) => row?.verdict === "gefallen" || row?.verdict === "verschwunden" },
  { key: "better", label: "Besser geworden (28 Tage)", test: (_page, { row }) => row?.verdict === "gestiegen" || row?.verdict === "neu" },
  { key: "notIndexed", label: "Nicht bei Google (fehlt im Index)", test: (page) => page.index?.indexed === false },
  { key: "waiting", label: "Wartet, bis Google die Änderung liest", test: (page, { row }) => row?.task?.kind === "warten" || Boolean(page.index?.indexed && unreadByGoogle(page.index)) },
  { key: "potential", label: "Mit Potenzial (mind. 1 Klick/Monat)", test: (_page, { potential }) => (potential?.clicks ?? 0) >= 1 },
  // Größter Hebel: Es wird schon gesucht, aber wir stehen nicht oben
  { key: "demand", label: "Wird gezeigt, aber nicht Top 3", test: (page) => (page.gsc?.impressions ?? 0) >= 10 && (page.gsc?.position ?? 100) > 3 },
  { key: "weak", label: "Schwächer als die Konkurrenz (Score unter 70)", test: (page) => page.score !== null && page.score < 70 },
  { key: "notTop10", label: "Nicht in den Top 10", test: (page) => Boolean(page.gsc || page.rankCheckedAt) && (googlePosition(page).value ?? 100) > 10 },
  { key: "lostRank", label: "Im SERP-Test 3+ Plätze verloren", test: (page) => (rankDrop(page.rankHistory) ?? 0) >= 3 },
  { key: "noClicks", label: "Gezeigt, aber keine Klicks", test: (page) => (page.gsc?.impressions ?? 0) >= 20 && (page.gsc?.clicks ?? 0) === 0 },
  { key: "unaudited", label: "Noch nie mit den Top 5 verglichen", test: (page) => !page.lastAuditId },
];

/** Schnellauswahl über der Tabelle – die häufigsten Fragen an die Money Pages. */
const QUICK: Array<{ label: string; condition: Condition; sort: SortKey }> = [
  { label: "Offene Aufgaben", condition: "todo", sort: "important" },
  { label: "Schlechter geworden", condition: "worse", sort: "impressions" },
  { label: "Besser geworden", condition: "better", sort: "impressions" },
  { label: "Nicht bei Google", condition: "notIndexed", sort: "volume" },
  { label: "Wartet auf Google", condition: "waiting", sort: "important" },
  { label: "Größtes Potenzial", condition: "potential", sort: "potential" },
];

const matchesType = (page: SeoCenterPage, type: TypeFilter) => type === "all" || (type === "money" ? isMoneyPage(page) : page.pageType === type);
const conditionTest = (condition: Condition) => CONDITIONS.find((entry) => entry.key === condition)!.test;

function IndexCell({ page }: { page: SeoCenterPage }) {
  if (!page.index) return <span className='text-slate-400'>–</span>;
  const unread = unreadByGoogle(page.index);
  if (!page.index.indexed) return <span className='font-semibold text-red-700' title={page.index.coverage}>fehlt</span>;
  return unread ? <span className='text-amber-700' title={unread}>alte Fassung</span> : <span className='text-emerald-700'>aktuell</span>;
}

function KeywordCell({ page, onSave }: { page: SeoCenterPage; onSave: (keyword: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(page.keyword);
  if (!editing) {
    return (
      <button type='button' onClick={() => setEditing(true)} className='group inline-flex items-center gap-1 text-left' title='Ziel-Keyword ändern'>
        <span>{page.keyword || <em className='text-slate-400'>kein Keyword</em>}</span>
        <Pencil className='h-3 w-3 text-slate-400 opacity-0 group-hover:opacity-100' />
        {page.keywordSource === "ai" && <span className='rounded bg-violet-50 px-1 text-[10px] text-violet-700'>KI</span>}
        {page.keywordSource === "autopilot" && <span className='rounded bg-emerald-50 px-1 text-[10px] text-emerald-700' title='Vom Autopiloten gegen Doppelbelegung gesetzt'>Autopilot</span>}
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

/** Platz laut Search Console (28 Tage aus dem Verlauf, sonst 30 Tage aus dem Seitenstand). */
function positionOf(page: SeoCenterPage, row?: OverviewRow) {
  if (row?.current.impressions) return row.current.position;
  return page.gsc?.impressions ? page.gsc.position : null;
}

export default function SeoPagesTable({
  pages,
  potential,
  rowsByPage,
  userId,
  applyDisabled,
  applying,
  onSaveKeyword,
  onApply,
}: {
  pages: SeoCenterPage[];
  potential: Map<string, PagePotential>;
  rowsByPage: Map<string, OverviewRow>;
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
  const [sort, setSort] = useState<SortKey>("important");
  const [pageNumber, setPageNumber] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [moreFilters, setMoreFilters] = useState(false);
  const [moreColumns, setMoreColumns] = useState(false);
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

  const contextOf = (page: SeoCenterPage): Context => ({ potential: potential.get(page.id), row: rowsByPage.get(page.id) });

  const quickCounts = useMemo(
    () => QUICK.map((quick) => pages.filter((page) => page.inSitemap && matchesType(page, type) && conditionTest(quick.condition)(page, { potential: potential.get(page.id), row: rowsByPage.get(page.id) })).length),
    [pages, potential, rowsByPage, type],
  );

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    const test = conditionTest(condition);
    const impact = (page: SeoCenterPage) => {
      const row = rowsByPage.get(page.id);
      return isOpenTask(row) ? (row!.task!.impact ?? 0) + 1_000 : (potential.get(page.id)?.clicks ?? 0);
    };
    return pages
      .filter((page) => page.inSitemap && matchesType(page, type) && test(page, { potential: potential.get(page.id), row: rowsByPage.get(page.id) }))
      .filter((page) => !term || `${page.path} ${page.keyword} ${seoPageName(page)}`.toLowerCase().includes(term))
      .sort((left, right) => {
        if (sort === "important") return impact(right) - impact(left) || (left.score ?? 999) - (right.score ?? 999);
        if (sort === "potential") return (potential.get(right.id)?.clicks ?? 0) - (potential.get(left.id)?.clicks ?? 0) || (left.score ?? 999) - (right.score ?? 999);
        if (sort === "volume") return (potential.get(right.id)?.volume ?? 0) - (potential.get(left.id)?.volume ?? 0);
        if (sort === "name") return seoPageName(left).localeCompare(seoPageName(right), "de");
        if (sort === "rank") return (positionOf(left, rowsByPage.get(left.id)) ?? 999) - (positionOf(right, rowsByPage.get(right.id)) ?? 999);
        if (sort === "clicks") return (rowsByPage.get(right.id)?.current.clicks ?? right.gsc?.clicks ?? -1) - (rowsByPage.get(left.id)?.current.clicks ?? left.gsc?.clicks ?? -1);
        if (sort === "impressions") return (rowsByPage.get(right.id)?.current.impressions ?? right.gsc?.impressions ?? -1) - (rowsByPage.get(left.id)?.current.impressions ?? left.gsc?.impressions ?? -1);
        return (left.score ?? 999) - (right.score ?? 999);
      });
  }, [condition, pages, potential, rowsByPage, search, sort, type]);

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
  const paginate = <Pagination page={currentPage} pageSize={pageSize} total={rows.length} onPage={setPageNumber} onPageSize={(size) => { setPageSize(size); setPageNumber(1); }} />;
  const chip = (active: boolean) => `rounded-full border px-3 py-1 text-sm font-medium ${active ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white text-slate-700 hover:border-slate-500"}`;

  return (
    <section className='rounded-xl border border-slate-200 bg-white p-5 shadow-sm'>
      <div className='flex flex-wrap items-center gap-3'>
        <div className='mr-auto'>
          <h2 className='text-lg font-semibold text-slate-950'>{type === "money" ? "Money Pages" : "Seiten"} ({rows.length})</h2>
          <p className='text-xs text-slate-500'>Platz, Klicks und Veränderung: Search Console, letzte 28 Tage. Ein Klick auf den Namen zeigt Verlauf, Ursachen und Verbesserung.</p>
        </div>
        <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder='Seite suchen, z. B. Siegen' aria-label='Seite suchen' className='rounded-md border border-slate-300 px-3 py-1.5 text-sm' />
        <button type='button' aria-pressed={moreFilters} onClick={() => setMoreFilters(!moreFilters)} className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm font-medium ${moreFilters ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 text-slate-700"}`}>
          <SlidersHorizontal className='h-4 w-4' /> Filter
        </button>
        <button type='button' aria-pressed={moreColumns} onClick={() => setMoreColumns(!moreColumns)} className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm font-medium ${moreColumns ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 text-slate-700"}`} title='Ziel-Keyword, Suchvolumen, SERP-Test, Score und Analyse-Datum einblenden'>
          <Columns3 className='h-4 w-4' /> Mehr Spalten
        </button>
      </div>

      <div className='mt-3 flex flex-wrap gap-2'>
        <button type='button' onClick={() => setCondition("all")} className={chip(condition === "all")}>Alle</button>
        {QUICK.map((quick, index) => {
          const active = condition === quick.condition;
          if (!quickCounts[index] && !active) return null;
          return (
            <button
              key={quick.label}
              type='button'
              onClick={() => {
                setCondition(active ? "all" : quick.condition);
                if (!active) setSort(quick.sort);
              }}
              className={chip(active)}>
              {quick.label} ({quickCounts[index]})
            </button>
          );
        })}
      </div>

      {moreFilters && (
        <div className='mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-3 text-sm'>
          <label className='inline-flex items-center gap-1.5'>
            Seitentyp
            <select value={type} onChange={(event) => setType(event.target.value as TypeFilter)} className='rounded-md border border-slate-300 px-2 py-1.5'>
              <option value='money'>Money Pages (Kaufabsicht)</option>
              <option value='all'>Alle Typen</option>
              {(Object.keys(SEO_PAGE_TYPE_LABELS) as SeoPageType[]).map((key) => <option key={key} value={key}>{SEO_PAGE_TYPE_LABELS[key]}</option>)}
            </select>
          </label>
          <label className='inline-flex items-center gap-1.5'>
            Zustand
            <select value={condition} onChange={(event) => setCondition(event.target.value as Condition)} className='rounded-md border border-slate-300 px-2 py-1.5'>
              {CONDITIONS.map((entry) => <option key={entry.key} value={entry.key}>{entry.label}</option>)}
            </select>
          </label>
          <label className='inline-flex items-center gap-1.5'>
            Sortierung
            <select value={sort} onChange={(event) => setSort(event.target.value as SortKey)} className='rounded-md border border-slate-300 px-2 py-1.5'>
              <option value='important'>Wichtigste zuerst</option>
              <option value='potential'>Größtes Potenzial zuerst</option>
              <option value='volume'>Meiste Suchen (Recherche)</option>
              <option value='rank'>Bester Platz zuerst</option>
              <option value='clicks'>Meiste Klicks</option>
              <option value='impressions'>Am häufigsten gezeigt</option>
              <option value='score'>Schlechtester Score zuerst</option>
              <option value='name'>Name</option>
            </select>
          </label>
        </div>
      )}

      <div className='mt-4 flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 p-3 text-sm'>
        <span className='mr-1 font-medium text-slate-800'>{selectedPages.length ? `${selectedPages.length} ausgewählt` : "Mehrere Seiten auf einmal verbessern:"}</span>
        <button type='button' onClick={() => toggle(filteredSelectable.map((page) => page.id), true)} className='rounded-md border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700'>
          Alle in der Liste wählen ({filteredSelectable.length})
        </button>
        {selectedPages.length > 0 && (
          <button type='button' onClick={() => setSelected(new Set())} className='rounded-md px-3 py-1.5 font-medium text-slate-600 hover:underline'>
            Auswahl leeren
          </button>
        )}
        <label className='ml-auto inline-flex items-center gap-2 text-slate-700' title='Ohne Haken werden Seiten übersprungen, deren letzte Analyse schon umgesetzt ist'>
          <input type='checkbox' checked={forceAudit} onChange={(event) => setForceAudit(event.target.checked)} className='h-4 w-4' />
          neu mit den Top 5 vergleichen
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
          className='inline-flex items-center gap-2 rounded-md bg-blue-700 px-4 py-2 font-semibold text-white disabled:opacity-50'>
          {applying ? <LoaderCircle className='h-4 w-4 animate-spin' /> : <Sparkles className='h-4 w-4' />}
          Ausgewählte verbessern
        </button>
      </div>
      {rows.length > pageSize && <div className='mt-4'>{paginate}</div>}
      <div className='mt-3 overflow-x-auto'>
        <table className={`w-full text-left text-sm ${moreColumns ? "min-w-[1400px]" : "min-w-[920px]"}`}>
          <thead className='text-xs text-slate-500'>
            <tr>
              <th className='py-2 pr-2'>
                <input
                  type='checkbox'
                  aria-label='Alle Seiten dieser Tabellenseite auswählen'
                  checked={allVisibleSelected}
                  onChange={(event) => toggle(visibleSelectable.map((page) => page.id), event.target.checked)}
                  className='h-4 w-4'
                />
              </th>
              <th className='py-2 pr-3 font-semibold'>Seite</th>
              <th className='py-2 pr-3 font-semibold' title='Durchschnittlicher Platz bei Google (Search Console, 28 Tage); Platz 1 ist ganz oben'>Platz</th>
              <th className='py-2 pr-3 font-semibold'>Klicks</th>
              <th className='py-2 pr-3 font-semibold'>Veränderung</th>
              <th className='py-2 pr-3 font-semibold'>Nächster Schritt</th>
              <th className='py-2 pr-3 font-semibold' title='Ist die Seite im Google-Index und kennt Google die aktuelle Fassung?'>Bei Google</th>
              <th className='py-2 pr-3 font-semibold' title='Geschätzte zusätzliche Klicks pro Monat in den Top 3'>Potenzial</th>
              {moreColumns && (
                <>
                  <th className='py-2 pr-3 font-semibold'>Ziel-Keyword</th>
                  <th className='py-2 pr-3 font-semibold' title='Wie oft gezeigt (Search Console, 28 Tage)'>Gezeigt</th>
                  <th className='py-2 pr-3 font-semibold' title='Suchen pro Monat für die Keywords dieser Seite (Keyword-Recherche)'>Suchen/Monat</th>
                  <th className='py-2 pr-3 font-semibold' title='Einzelne Google-Suche aus Sicht des Ortes (DataForSEO) – nur zur Kontrolle'>SERP-Test</th>
                  <th className='py-2 pr-3 font-semibold' title='Vergleich mit den Top 5 (0–100)'>Score</th>
                  <th className='py-2 font-semibold'>Verglichen am</th>
                </>
              )}
            </tr>
          </thead>
          <tbody className='divide-y divide-slate-100'>
            {visible.map((page) => {
              const { row, potential: chance } = contextOf(page);
              const position = positionOf(page, row);
              const task = row?.task;
              return (
                <tr key={page.id} className={selected.has(page.id) ? "bg-blue-50/60" : undefined}>
                  <td className='py-2.5 pr-2 align-top'>
                    <input
                      type='checkbox'
                      aria-label={`${seoPageName(page)} auswählen`}
                      disabled={!selectable(page)}
                      title={selectable(page) ? undefined : "Liegt im Code – nicht automatisch änderbar"}
                      checked={selected.has(page.id)}
                      onChange={(event) => toggle([page.id], event.target.checked)}
                      className='h-4 w-4'
                    />
                  </td>
                  <td className='py-2.5 pr-3 align-top'>
                    <Link href={`/admin/${encodeURIComponent(userId)}/seo/${page.id}`} className='font-medium text-blue-700 hover:underline'>{seoPageName(page)}</Link>
                    <span className='block text-xs text-slate-500'>{page.path} · {SEO_PAGE_TYPE_LABELS[page.pageType]}</span>
                  </td>
                  <td className='py-2.5 pr-3 align-top font-semibold'>
                    {place(position)}
                    {row && row.previous.position !== null && position !== null && Math.abs(row.previous.position - position) >= 0.5 && (
                      <span className='block text-xs font-normal text-slate-500'>vorher {place(row.previous.position)}</span>
                    )}
                  </td>
                  <td className='py-2.5 pr-3 align-top'>{row ? formatNumber(row.current.clicks) : page.gsc ? formatNumber(page.gsc.clicks) : "–"}</td>
                  <td className='py-2.5 pr-3 align-top'>{row && row.verdict !== "zu wenig Daten" ? <VerdictBadge verdict={row.verdict} basis={row.basis} /> : <span className='text-slate-400' title='Zu wenig Daten für eine Bewertung'>–</span>}</td>
                  <td className='max-w-64 py-2.5 pr-3 align-top' title={task?.reason}>
                    {task && task.kind !== "nichts" ? (
                      <Link href={`/admin/${encodeURIComponent(userId)}/seo/${page.id}`} className={task.kind === "warten" ? "text-slate-500 hover:underline" : "font-medium text-slate-900 hover:underline"}>
                        {task.title}
                      </Link>
                    ) : (
                      <span className='text-slate-400'>{task ? "nichts zu tun" : "–"}</span>
                    )}
                  </td>
                  <td className='py-2.5 pr-3 align-top'><IndexCell page={page} /></td>
                  <td className='py-2.5 pr-3 align-top' title={chance?.summary}>
                    {chance?.clicks ? <span className='font-semibold text-emerald-700'>+{formatClicks(chance.clicks)}</span> : <span className='text-slate-400'>–</span>}
                  </td>
                  {moreColumns && (
                    <>
                      <td className='py-2.5 pr-3 align-top'><KeywordCell page={page} onSave={(keyword) => onSaveKeyword(page.id, keyword)} /></td>
                      <td className='py-2.5 pr-3 align-top'>{row ? formatNumber(row.current.impressions) : page.gsc ? formatNumber(page.gsc.impressions) : "–"}</td>
                      <td className='py-2.5 pr-3 align-top'>{chance?.volume ? formatNumber(chance.volume) : <span className='text-slate-400'>–</span>}</td>
                      <td className='py-2.5 pr-3 align-top text-slate-600'>{rankLabel(page.rank)}</td>
                      <td className={`py-2.5 pr-3 align-top font-semibold ${scoreTone(page.score)}`}>{page.score ?? "–"}</td>
                      <td className='py-2.5 align-top text-xs text-slate-500'>{page.lastAuditAt ? new Date(page.lastAuditAt).toLocaleDateString("de-DE") : "noch nie"}</td>
                    </>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
        {!rows.length && <p className='py-6 text-center text-sm text-slate-500'>Keine Seiten für diese Auswahl.</p>}
      </div>
      <div className='mt-3'>{paginate}</div>
    </section>
  );
}
