"use client";

import type { CityServiceKey } from "@/types/city/CityServicePage";
import type { SeoCenterPage, SeoCenterRun } from "@/types/seo/SeoCenter";
import type { SeoKeywordResearch, SeoResearchRow, SeoResearchStatus } from "@/types/seo/SeoKeywordResearch";
import { ArrowDown, ArrowUp, FilePlus2, LoaderCircle, RefreshCw, Sparkles, Telescope } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { applyConfirmText, formatDecimal, formatNumber, Pagination, RunState } from "./SeoUi";

const STATUS: Record<SeoResearchStatus, { label: string; hint: string; tone: string }> = {
  top: { label: "Top 3", hint: "Wir stehen in den Top 3.", tone: "bg-emerald-100 text-emerald-800" },
  visible: { label: "Seite 1", hint: "Auf Platz 4–10 – mit Optimierung in die Top 3.", tone: "bg-lime-100 text-lime-900" },
  weak: { label: "Seite 2+", hint: "Google zeigt uns, aber hinter Platz 10.", tone: "bg-amber-100 text-amber-900" },
  invisible: { label: "Nicht sichtbar", hint: "Eine passende Seite gibt es, Google zeigt sie für dieses Keyword aber nicht.", tone: "bg-sky-100 text-sky-900" },
  missing: { label: "Ohne Seite", hint: "Keine Seite ist für dieses Keyword zuständig.", tone: "bg-slate-200 text-slate-800" },
};

type StatusFilter = SeoResearchStatus | "all" | "notTop";
type Sort = "volume" | "cpc" | "position";

const COMPETITION: Record<string, string> = { LOW: "niedrig", MEDIUM: "mittel", HIGH: "hoch" };

function Trend({ value }: { value: number | null }) {
  if (value === null || Math.abs(value) < 0.1) return null;
  const up = value > 0;
  return (
    <span className={`ml-1 inline-flex items-center text-xs ${up ? "text-emerald-700" : "text-red-700"}`} title='Letzte 3 Monate im Vergleich zum Jahresschnitt'>
      {up ? <ArrowUp className='h-3 w-3' /> : <ArrowDown className='h-3 w-3' />}
      {Math.round(Math.abs(value) * 100)} %
    </span>
  );
}

export default function SeoResearchPanel({
  research,
  loading,
  busy,
  pages,
  userId,
  run,
  improveDisabled,
  onRefresh,
  onImprove,
  onLanding,
}: {
  research: SeoKeywordResearch | null;
  loading: boolean;
  busy: string | null;
  pages: SeoCenterPage[];
  userId: string;
  run: SeoCenterRun | null;
  improveDisabled: boolean;
  onRefresh: () => void;
  onImprove: (pageIds: string[]) => void;
  onLanding: (keyword: string, serviceKey: CityServiceKey) => void;
}) {
  const [term, setTerm] = useState("all");
  const [status, setStatus] = useState<StatusFilter>("notTop");
  const [onlyIdeas, setOnlyIdeas] = useState(false);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<Sort>("volume");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [requested, setRequested] = useState<Set<string>>(() => new Set());
  const pageById = useMemo(() => new Map(pages.map((entry) => [entry.id, entry])), [pages]);

  const rows = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase("de-DE");
    return (research?.rows ?? [])
      .filter(
        (row) =>
          (term === "all" || row.term === term) &&
          (status === "all" || (status === "notTop" ? row.status !== "top" : row.status === status)) &&
          (!onlyIdeas || row.source === "idea") &&
          (!needle || row.keyword.includes(needle) || (row.pagePath ?? "").toLocaleLowerCase("de-DE").includes(needle)),
      )
      .sort((left, right) =>
        sort === "cpc" ? (right.cpc ?? -1) - (left.cpc ?? -1) : sort === "position" ? (left.position ?? 999) - (right.position ?? 999) : (right.volume ?? 0) - (left.volume ?? 0) || right.impressions - left.impressions,
      );
  }, [research, term, status, onlyIdeas, search, sort]);

  const statusCounts = useMemo(() => {
    const counts: Partial<Record<StatusFilter, number>> = { all: 0, notTop: 0 };
    (research?.rows ?? []).filter((row) => term === "all" || row.term === term).forEach((row) => {
      counts.all = (counts.all ?? 0) + 1;
      if (row.status !== "top") counts.notTop = (counts.notTop ?? 0) + 1;
      counts[row.status] = (counts[row.status] ?? 0) + 1;
    });
    return counts;
  }, [research, term]);

  const improve = (row: SeoResearchRow, target: SeoCenterPage) => {
    const reason = `Anlass: „${row.keyword}“ wird ${row.volume === null ? "gesucht" : `${formatNumber(row.volume)}-mal im Monat gesucht`}${row.position === null ? ", die Seite ist dafür nicht sichtbar" : `, Position ${formatDecimal(row.position)}`}.`;
    if (!window.confirm(applyConfirmText([target], true, reason))) return;
    onImprove([target.id]);
    setRequested((current) => new Set([...current, target.id]));
  };

  const refresh = () => {
    if (window.confirm("Keyword-Recherche jetzt neu ausführen?\n\nFragt das Suchvolumen jeder Leistung in jedem Ort bei Google Ads ab und sucht neue Keyword-Ideen (ca. 0,35 $ DataForSEO, dauert etwa 15 Sekunden). Läuft sonst automatisch einmal im Monat.")) onRefresh();
  };

  if (!research) {
    return (
      <section className='rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center'>
        <Telescope className='mx-auto h-8 w-8 text-slate-400' />
        <h2 className='mt-3 text-lg font-semibold text-slate-950'>Keyword-Recherche</h2>
        <p className='mx-auto mt-2 max-w-2xl text-sm text-slate-600'>
          Ermittelt für jede Leistung in jedem Ort, wie oft bei Google gesucht wird (z. B. „entrümpelung siegen“, „haushaltsauflösung olpe“), was ein Klick bei Google Ads kostet und ob wir dafür
          gefunden werden. Dazu kommen neue Keyword-Ideen aus dem Google-Keyword-Planer. Kosten ca. 0,35 $, danach automatisch einmal im Monat.
        </p>
        <button type='button' disabled={busy !== null || loading} onClick={refresh} className='mt-4 inline-flex items-center gap-2 rounded-md bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50'>
          {busy === "refresh" || loading ? <LoaderCircle className='h-4 w-4 animate-spin' /> : <Telescope className='h-4 w-4' />} Recherche starten
        </button>
      </section>
    );
  }

  const totalVolume = research.terms.reduce((sum, entry) => sum + entry.volume, 0);
  const visibleVolume = research.terms.reduce((sum, entry) => sum + entry.volume * entry.visibleShare, 0);

  return (
    <section className='space-y-5'>
      <div className='flex flex-wrap items-end justify-between gap-3'>
        <div>
          <h2 className='text-xl font-semibold text-slate-950'>Keyword-Recherche</h2>
          <p className='text-sm text-slate-500'>
            Stand {new Date(research.generatedAt).toLocaleDateString("de-DE")} · {formatNumber(research.checked)} Keywords geprüft · Suchvolumen: Google Ads (Ø pro Monat, Deutschland) · Position: Search
            Console (28 Tage)
          </p>
        </div>
        <button type='button' disabled={busy !== null} onClick={refresh} className='inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 disabled:opacity-50'>
          {busy === "refresh" ? <LoaderCircle className='h-4 w-4 animate-spin' /> : <RefreshCw className='h-4 w-4' />} Recherche aktualisieren
        </button>
      </div>

      <div className='rounded-xl border border-slate-200 bg-white p-5'>
        <div className='flex flex-wrap items-baseline justify-between gap-2'>
          <h3 className='font-semibold text-slate-950'>Nachfrage nach Leistung</h3>
          <p className='text-sm text-slate-600'>
            {formatNumber(totalVolume)} Suchen pro Monat im Einsatzgebiet – davon stehen wir bei <strong>{totalVolume ? Math.round((visibleVolume / totalVolume) * 100) : 0} %</strong> auf Seite 1.
          </p>
        </div>
        <div className='mt-3 overflow-x-auto'>
          <table className='w-full min-w-[760px] text-left text-sm'>
            <thead className='text-xs uppercase text-slate-500'>
              <tr>
                <th className='py-2 font-semibold'>Thema</th>
                <th className='py-2 text-right font-semibold'>Suchen/Monat</th>
                <th className='py-2 text-right font-semibold'>Ø CPC</th>
                <th className='py-2 pl-4 font-semibold'>Auf Seite 1</th>
                <th className='py-2 text-right font-semibold'>Eigene Seiten</th>
                <th className='py-2 pl-4 font-semibold'>Meiste Suchen in</th>
                <th className='py-2' />
              </tr>
            </thead>
            <tbody className='divide-y divide-slate-100'>
              {research.terms.map((entry) => (
                <tr key={entry.term} className={term === entry.term ? "bg-blue-50" : "hover:bg-slate-50"}>
                  <td className='py-2'>
                    <button
                      type='button'
                      onClick={() => {
                        setTerm(term === entry.term ? "all" : entry.term);
                        setPage(1);
                      }}
                      className='font-medium text-blue-700 hover:underline'
                      title='Keywords dieses Themas unten anzeigen'>
                      {entry.label}
                    </button>
                    {entry.role === "synonym" && <span className='ml-2 text-xs text-slate-400' title='Gehört als Nebenkeyword auf die bestehenden Leistungsseiten'>Nebenkeyword</span>}
                  </td>
                  <td className='py-2 text-right font-semibold'>{formatNumber(entry.volume)}</td>
                  <td className='py-2 text-right'>{entry.cpc === null ? "–" : `${entry.cpc.toLocaleString("de-DE", { minimumFractionDigits: 2 })} €`}</td>
                  <td className='py-2 pl-4'>
                    <div className='flex items-center gap-2'>
                      <div className='h-2 w-24 overflow-hidden rounded-full bg-slate-100'>
                        <div className='h-full rounded-full bg-emerald-600' style={{ width: `${Math.round(entry.visibleShare * 100)}%` }} />
                      </div>
                      <span className='text-xs text-slate-600'>{Math.round(entry.visibleShare * 100)} %</span>
                    </div>
                  </td>
                  <td className='py-2 text-right'>{entry.dedicatedPages ? formatNumber(entry.dedicatedPages) : <span className='font-semibold text-amber-700'>keine</span>}</td>
                  <td className='py-2 pl-4 text-xs text-slate-600'>{entry.topCities.slice(0, 3).map((city) => `${city.city} (${formatNumber(city.volume)})`).join(", ") || "–"}</td>
                  <td className='py-2 text-right'>
                    {entry.role === "own" && entry.dedicatedPages === 0 && entry.volume >= 30 && (
                      <button
                        type='button'
                        disabled={busy !== null}
                        onClick={() =>
                          window.confirm(`Landingpages „${entry.label} <Ort>“ für alle Orte anlegen?\n\nDie Seiten sind erst nach deiner Freigabe unter Page-Builder → Landingpages öffentlich.`) &&
                          onLanding(entry.label, entry.serviceKey)
                        }
                        className='inline-flex items-center gap-1.5 whitespace-nowrap rounded-md bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-50'>
                        {busy === `landing:${entry.label}` ? <LoaderCircle className='h-3.5 w-3.5 animate-spin' /> : <FilePlus2 className='h-3.5 w-3.5' />} Landingpages anlegen
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className='space-y-3'>
        <div className='flex flex-wrap gap-2'>
          {(["notTop", "all", "invisible", "weak", "visible", "top", "missing"] as StatusFilter[]).map((key) => (
            <button
              key={key}
              type='button'
              title={key === "notTop" ? "Alles, wo wir noch nicht in den Top 3 stehen" : key === "all" ? undefined : STATUS[key].hint}
              onClick={() => {
                setStatus(key);
                setPage(1);
              }}
              className={`rounded-full border px-3 py-1.5 text-sm ${status === key ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-slate-400"}`}>
              {key === "notTop" ? "Noch nicht Top 3" : key === "all" ? "Alle" : STATUS[key].label} <span className='opacity-70'>{formatNumber(statusCounts[key] ?? 0)}</span>
            </button>
          ))}
        </div>
        <div className='flex flex-wrap items-center gap-3'>
          <input
            type='search'
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder='Keyword, Ort oder Seite …'
            className='w-full max-w-sm rounded-md border border-slate-300 px-3 py-2 text-sm'
          />
          <select
            value={term}
            onChange={(event) => {
              setTerm(event.target.value);
              setPage(1);
            }}
            className='rounded-md border border-slate-300 px-2 py-2 text-sm'
            aria-label='Thema'>
            <option value='all'>Alle Themen</option>
            {research.terms.map((entry) => <option key={entry.term} value={entry.term}>{entry.label}</option>)}
          </select>
          <label className='flex items-center gap-2 text-sm text-slate-700'>
            <input type='checkbox' checked={onlyIdeas} onChange={(event) => setOnlyIdeas(event.target.checked)} className='h-4 w-4' />
            nur neue Ideen
          </label>
          <label className='text-sm text-slate-700'>
            Sortieren
            <select value={sort} onChange={(event) => setSort(event.target.value as Sort)} className='ml-2 rounded-md border border-slate-300 px-2 py-2'>
              <option value='volume'>Suchvolumen</option>
              <option value='cpc'>Klickpreis</option>
              <option value='position'>Position</option>
            </select>
          </label>
        </div>

        <div className='overflow-x-auto rounded-xl border border-slate-200 bg-white'>
          <table className='w-full min-w-[980px] text-left text-sm'>
            <thead className='border-b border-slate-200 bg-slate-50 text-xs text-slate-500'>
              <tr>
                <th className='px-4 py-3 font-semibold'>Keyword</th>
                <th className='px-4 py-3 text-right font-semibold'>Suchen/Monat</th>
                <th className='px-4 py-3 text-right font-semibold' title='Klickpreis bei Google Ads – je höher, desto wertvoller'>CPC</th>
                <th className='px-4 py-3 font-semibold' title='Wettbewerb bei Google Ads'>Wettbewerb</th>
                <th className='px-4 py-3 text-right font-semibold'>Position</th>
                <th className='px-4 py-3 font-semibold'>Status</th>
                <th className='px-4 py-3 font-semibold'>Zuständige Seite</th>
                <th className='px-4 py-3 font-semibold'>Verbessern</th>
              </tr>
            </thead>
            <tbody className='divide-y divide-slate-100'>
              {rows.slice((page - 1) * pageSize, page * pageSize).map((row) => {
                const target = row.pageId ? pageById.get(row.pageId) : undefined;
                return (
                  <tr key={row.keyword} className='align-top hover:bg-slate-50'>
                    <td className='px-4 py-3 font-medium text-slate-900'>
                      {row.keyword}
                      {row.source === "idea" && <span className='ml-2 rounded bg-violet-100 px-1.5 py-0.5 text-xs text-violet-800' title='Vorschlag aus dem Google-Keyword-Planer'>neue Idee</span>}
                    </td>
                    <td className='px-4 py-3 text-right font-semibold'>
                      {row.volume === null ? <span className='font-normal text-slate-400' title='Unter 10 Suchen pro Monat'>&lt; 10</span> : formatNumber(row.volume)}
                      <Trend value={row.trend} />
                    </td>
                    <td className='px-4 py-3 text-right'>{row.cpc === null ? "–" : `${row.cpc.toLocaleString("de-DE", { minimumFractionDigits: 2 })} €`}</td>
                    <td className='px-4 py-3 text-slate-600'>{row.competition ? COMPETITION[row.competition] : "–"}</td>
                    <td className='px-4 py-3 text-right'>
                      {row.position === null ? "–" : formatDecimal(row.position)}
                      {row.impressions > 0 && <span className='block text-xs text-slate-400'>{formatNumber(row.impressions)} Impr.</span>}
                    </td>
                    <td className='px-4 py-3'>
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS[row.status].tone}`} title={STATUS[row.status].hint}>{STATUS[row.status].label}</span>
                    </td>
                    <td className='max-w-xs px-4 py-3'>
                      {target ? (
                        <>
                          <Link href={`/admin/${encodeURIComponent(userId)}/seo/${target.id}`} className='block truncate text-blue-700 hover:underline' title={target.path}>{target.path}</Link>
                          {row.pageMatch === "service" && <span className='text-xs text-slate-500' title='Synonym der Leistung im selben Ort – fließt bei der nächsten Überarbeitung als Nebenkeyword ein'>als Nebenkeyword</span>}
                        </>
                      ) : (
                        <span className='text-xs text-slate-400'>keine passende Seite</span>
                      )}
                    </td>
                    <td className='px-4 py-3'>
                      {target?.editable && row.status !== "top" ? (
                        <>
                          <button
                            type='button'
                            disabled={improveDisabled}
                            onClick={() => improve(row, target)}
                            className='inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-violet-300 bg-violet-50 px-2.5 py-1 text-xs font-semibold text-violet-800 hover:bg-violet-100 disabled:opacity-50'>
                            <Sparkles className='h-3.5 w-3.5' /> Seite verbessern
                          </button>
                          <div className='mt-1'>
                            <RunState run={run} requested={requested} pageId={target.id} userId={userId} />
                          </div>
                        </>
                      ) : target && !target.editable ? (
                        <span className='text-xs text-slate-400'>liegt im Code</span>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!rows.length && <p className='p-6 text-center text-sm text-slate-500'>Keine Keywords für diesen Filter.</p>}
        </div>
        <Pagination
          page={page}
          pageSize={pageSize}
          total={rows.length}
          onPage={setPage}
          onPageSize={(size) => {
            setPageSize(size);
            setPage(1);
          }}
        />
      </div>
    </section>
  );
}
