"use client";

import { rankLabel, scoreTone, SEO_PAGE_TYPE_LABELS } from "@/lib/seoCenterLabels";
import type { SeoCenterPage, SeoPageType } from "@/types/seo/SeoCenter";
import { ArrowDown, ArrowUp, Check, LoaderCircle, Pencil, Sparkles } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { isMoneyPage } from "@/lib/seoIntent";

type SortKey = "path" | "score" | "rank" | "issues" | "clicks" | "impressions";

const CITY_TYPES: SeoPageType[] = ["stadt", "stadt-service"];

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
  userId,
  applyDisabled,
  applying,
  onSaveKeyword,
  onApply,
}: {
  pages: SeoCenterPage[];
  userId: string;
  applyDisabled: boolean;
  applying: boolean;
  onSaveKeyword: (pageId: string, keyword: string) => void;
  onApply: (pageIds: string[]) => void;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // Standard: Money Pages – Seiten, die direkt Anfragen bringen
  const [type, setType] = useState<SeoPageType | "all" | "money">("money");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortKey>("score");

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return pages
      .filter((page) => page.inSitemap && (type === "all" || (type === "money" ? isMoneyPage(page) : page.pageType === type)))
      .filter((page) => !term || `${page.path} ${page.keyword}`.toLowerCase().includes(term))
      .sort((left, right) => {
        if (sort === "path") return left.path.localeCompare(right.path, "de");
        if (sort === "rank") return (left.rank ?? 999) - (right.rank ?? 999);
        if (sort === "issues") return right.openIssues - left.openIssues;
        if (sort === "clicks") return (right.gsc?.clicks ?? -1) - (left.gsc?.clicks ?? -1);
        if (sort === "impressions") return (right.gsc?.impressions ?? -1) - (left.gsc?.impressions ?? -1);
        return (left.score ?? 999) - (right.score ?? 999);
      });
  }, [pages, search, sort, type]);

  const selectable = (page: SeoCenterPage) => page.editable && Boolean(page.keyword);
  const selectedPages = pages.filter((page) => selected.has(page.id) && selectable(page));
  const visibleSelectable = rows.filter(selectable);
  const allVisibleSelected = visibleSelectable.length > 0 && visibleSelectable.every((page) => selected.has(page.id));
  const toggle = (ids: string[], on: boolean) =>
    setSelected((current) => {
      const next = new Set(current);
      ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
      return next;
    });
  const cityPageIds = pages.filter((page) => page.inSitemap && CITY_TYPES.includes(page.pageType) && selectable(page)).map((page) => page.id);

  return (
    <section className='rounded-xl border border-slate-200 bg-white p-5 shadow-sm'>
      <div className='flex flex-wrap items-center gap-3'>
        <h2 className='mr-auto text-lg font-semibold text-slate-950'>Seiten ({rows.length})</h2>
        <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder='Pfad oder Keyword suchen' className='rounded-md border border-slate-300 px-3 py-1.5 text-sm' />
        <select value={type} onChange={(event) => setType(event.target.value as SeoPageType | "all" | "money")} className='rounded-md border border-slate-300 px-2 py-1.5 text-sm'>
          <option value='money'>Money Pages (Kaufabsicht)</option>
          <option value='all'>Alle Typen</option>
          {(Object.keys(SEO_PAGE_TYPE_LABELS) as SeoPageType[]).map((key) => <option key={key} value={key}>{SEO_PAGE_TYPE_LABELS[key]}</option>)}
        </select>
        <select value={sort} onChange={(event) => setSort(event.target.value as SortKey)} className='rounded-md border border-slate-300 px-2 py-1.5 text-sm'>
          <option value='score'>Schlechtester Score zuerst</option>
          <option value='rank'>Beste Position zuerst</option>
          <option value='issues'>Meiste offene Punkte</option>
          <option value='clicks'>Meiste Klicks (Google)</option>
          <option value='impressions'>Meiste Impressionen (Google)</option>
          <option value='path'>Pfad</option>
        </select>
      </div>

      <div className='mt-4 flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-3 text-sm'>
        <span className='mr-1 font-medium text-slate-800'>{selectedPages.length} ausgewählt</span>
        <button type='button' onClick={() => toggle(cityPageIds, true)} className='rounded-md border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700'>
          Alle Stadtseiten ({cityPageIds.length})
        </button>
        <button type='button' onClick={() => toggle(visibleSelectable.map((page) => page.id), true)} className='rounded-md border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700'>
          Alle gefilterten ({visibleSelectable.length})
        </button>
        {selected.size > 0 && (
          <button type='button' onClick={() => setSelected(new Set())} className='rounded-md px-3 py-1.5 font-medium text-slate-600 hover:underline'>
            Auswahl leeren
          </button>
        )}
        <button
          type='button'
          disabled={applyDisabled || selectedPages.length === 0}
          onClick={() => {
            const count = selectedPages.length;
            const message = [
              `KI-Vorschläge für ${count} Seiten automatisch umsetzen?`,
              "",
              "Je Seite: Wettbewerbsanalyse der Top 5 (falls keine oder älter als 30 Tage), neuer Title & Description, Umbau der Pagebuilder-Blöcke (überarbeiten, entfernen, neu), danach Kontroll-Analyse. Jeder Umbau lässt sich auf der Detailseite rückgängig machen.",
              `Die Änderungen gehen direkt live. Kosten ca. ${(count * 2 * 0.002).toFixed(2)} $ DataForSEO + KI.`,
            ].join("\n");
            if (window.confirm(message)) {
              onApply(selectedPages.map((page) => page.id));
              setSelected(new Set());
            }
          }}
          className='ml-auto inline-flex items-center gap-2 rounded-md bg-violet-700 px-4 py-2 font-semibold text-white disabled:opacity-50'>
          {applying ? <LoaderCircle className='h-4 w-4 animate-spin' /> : <Sparkles className='h-4 w-4' />}
          KI-Vorschläge umsetzen
        </button>
      </div>
      <div className='mt-4 overflow-x-auto'>
        <table className='w-full min-w-[1080px] text-left text-sm'>
          <thead className='text-xs uppercase text-slate-500'>
            <tr>
              <th className='py-2 pr-2'>
                <input
                  type='checkbox'
                  aria-label='Alle sichtbaren Seiten auswählen'
                  checked={allVisibleSelected}
                  onChange={(event) => toggle(visibleSelectable.map((page) => page.id), event.target.checked)}
                  className='h-4 w-4'
                />
              </th>
              <th className='py-2 pr-3'>Seite</th>
              <th className='py-2 pr-3'>Keyword</th>
              <th className='py-2 pr-3'>Ort</th>
              <th className='py-2 pr-3'>Position</th>
              <th className='py-2 pr-3'>Score</th>
              <th className='py-2 pr-3'>Offen</th>
              <th className='py-2 pr-3' title='Google Search Console, letzte 30 Tage'>Klicks</th>
              <th className='py-2 pr-3' title='Google Search Console, letzte 30 Tage'>Impr.</th>
              <th className='py-2 pr-3' title='Ø Position laut Search Console, letzte 30 Tage'>Ø Pos.</th>
              <th className='py-2'>Analyse</th>
            </tr>
          </thead>
          <tbody className='divide-y divide-slate-100'>
            {rows.slice(0, 300).map((page) => (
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
                <td className='py-2 pr-3 text-slate-600'>{page.locationName}</td>
                <td className='py-2 pr-3 font-semibold'>{rankLabel(page.rank)} <RankTrend page={page} /></td>
                <td className={`py-2 pr-3 font-semibold ${scoreTone(page.score)}`}>{page.score ?? "–"}</td>
                <td className='py-2 pr-3'>{page.lastAuditId ? page.openIssues : "–"}</td>
                <td className='py-2 pr-3'>{page.gsc ? page.gsc.clicks.toLocaleString("de-DE") : "–"}</td>
                <td className='py-2 pr-3'>{page.gsc ? page.gsc.impressions.toLocaleString("de-DE") : "–"}</td>
                <td className='py-2 pr-3'>{page.gsc?.position ? page.gsc.position.toLocaleString("de-DE") : "–"}</td>
                <td className='py-2 text-xs text-slate-500'>{page.lastAuditAt ? new Date(page.lastAuditAt).toLocaleDateString("de-DE") : "noch nie"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length > 300 && <p className='mt-2 text-xs text-slate-500'>Es werden 300 von {rows.length} Seiten angezeigt – Filter oder Suche nutzen.</p>}
      </div>
    </section>
  );
}
