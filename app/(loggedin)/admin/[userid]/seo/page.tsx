"use client";

import type { SeoKeywordFilter, SeoKeywordScope } from "@/lib/seoKeywordReport";
import { researchCities } from "@/lib/seoKeywordResearchPlan";
import { buildSeoOpportunities } from "@/lib/seoOpportunities";
import type { SeoPageType } from "@/types/seo/SeoCenter";
import { LoaderCircle, Settings2 } from "lucide-react";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import SeoSettingsPanel from "./_components/history/SeoSettingsPanel";
import { useSeoHistory } from "./_components/history/useSeoHistory";
import CompetitorsPanel from "./_components/insights/CompetitorsPanel";
import InsightsOverview from "./_components/insights/InsightsOverview";
import { selectWeek, WeekPicker } from "./_components/insights/insightsUi";
import KeywordDrawer from "./_components/insights/KeywordDrawer";
import RankingsTable, { isRankingFilter } from "./_components/insights/RankingsTable";
import SerpsPanel from "./_components/insights/SerpsPanel";
import { useSeoInsights } from "./_components/insights/useSeoInsights";
import WeeklyReport from "./_components/insights/WeeklyReport";
import SeoActivityBar from "./_components/SeoActivityBar";
import SeoAutopilotPanel from "./_components/SeoAutopilotPanel";
import SeoKeywordsPanel, { KEYWORD_FILTERS, KEYWORD_SCOPES, keywordCounts } from "./_components/SeoKeywordsPanel";
import SeoMapsVisibility from "./_components/SeoMapsVisibility";
import SeoMoneyLoopPanel from "./_components/SeoMoneyLoopPanel";
import type { OpportunityHandlers } from "./_components/SeoOpportunity";
import SeoPagesTable, { type PagePotential } from "./_components/SeoPagesTable";
import SeoResearchPanel from "./_components/SeoResearchPanel";
import SeoRunPanel from "./_components/SeoRunPanel";
import SeoSummaryPanel from "./_components/SeoSummaryPanel";
import SeoTabs, { parseSeoTab, type RankingsView, type SeoNavigate, type SeoTab } from "./_components/SeoTabs";
import { buildTodos } from "./_components/SeoTodoList";
import SeoToday from "./_components/SeoToday";
import { useSeoCenter } from "./_components/useSeoCenter";
import { useSeoKeywords } from "./_components/useSeoKeywords";
import { useSeoResearch } from "./_components/useSeoResearch";

const isKeywordFilter = (value: string | null): value is SeoKeywordFilter => KEYWORD_FILTERS.some((filter) => filter.key === value);
const isKeywordScope = (value: string | null): value is SeoKeywordScope => KEYWORD_SCOPES.some((scope) => scope.key === value);
/** Bereiche mit Wochenauswahl. */
const INSIGHT_TABS = new Set<SeoTab>(["overview", "rankings", "weekly", "competitors"]);

export default function SeoCenterPage() {
  const { userid } = useParams<{ userid: string }>();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const seo = useSeoCenter();
  const keywords = useSeoKeywords();
  const research = useSeoResearch(userid);
  const history = useSeoHistory();
  const insights = useSeoInsights();
  // Von Hand angestoßene Seiten – zeigen „wartet“, bis der Lauf sie erreicht
  const [requested, setRequested] = useState<Set<string>>(() => new Set());

  const tab = parseSeoTab(searchParams.get("tab"));
  const filterParam = searchParams.get("filter");
  const keywordFilter: SeoKeywordFilter = isKeywordFilter(filterParam) ? filterParam : "all";
  const scopeParam = searchParams.get("scope");
  // Standard: Anfragen mit Kaufabsicht – damit verdienen wir Geld
  const keywordScope: SeoKeywordScope = isKeywordScope(scopeParam) ? scopeParam : "money";
  const viewParam = searchParams.get("view");
  const rankingsView: RankingsView = viewParam === "research" || viewParam === "queries" ? viewParam : "rankings";
  const rankingFilterParam = searchParams.get("rf");
  const selection = useMemo(() => selectWeek(insights.data, searchParams.get("week"), Number(searchParams.get("vs") || 1)), [insights.data, searchParams]);
  const openKeyword = searchParams.get("kw");

  // Tab, Woche, Filter und Ansicht stehen in der URL: Zurück-Taste und Links funktionieren
  const pushParams = useCallback(
    (change: (params: URLSearchParams) => void, replace = false) => {
      const params = new URLSearchParams(searchParams.toString());
      change(params);
      const url = `${pathname}?${params}`;
      if (replace) router.replace(url, { scroll: false });
      else router.push(url, { scroll: false });
    },
    [pathname, router, searchParams],
  );
  const navigate: SeoNavigate = useCallback(
    (nextTab, options = {}) => {
      // Neuer Bereich beginnt oben (die Tab-Leiste bleibt sichtbar)
      if (nextTab !== parseSeoTab(searchParams.get("tab"))) window.scrollTo({ top: 0 });
      pushParams((params) => {
        // Woche und Vergleich bleiben, alles andere gehört zum alten Bereich
        for (const key of [...params.keys()]) if (!["week", "vs"].includes(key)) params.delete(key);
        params.set("tab", nextTab);
        if (nextTab === "rankings" && options.view && options.view !== "rankings") params.set("view", options.view);
        if (nextTab === "rankings" && options.filter && options.filter !== "all") params.set("filter", options.filter);
        if (nextTab === "rankings" && options.rankingFilter && options.rankingFilter !== "all") params.set("rf", options.rankingFilter);
      });
    },
    [pushParams, searchParams],
  );
  const navigateKeywords = (filter: SeoKeywordFilter, scope: SeoKeywordScope) =>
    pushParams((params) => {
      params.set("tab", "rankings");
      params.set("view", "queries");
      if (filter !== "all") params.set("filter", filter);
      else params.delete("filter");
      if (scope !== "money") params.set("scope", scope);
      else params.delete("scope");
    });
  const setWeek = (week: string, vs: 1 | 4) =>
    pushParams((params) => {
      params.set("week", week);
      if (vs === 4) params.set("vs", "4");
      else params.delete("vs");
    }, true);
  const showKeyword = (keyword: string, serpPageId?: string | null) =>
    pushParams((params) => {
      params.set("kw", keyword);
      if (serpPageId) params.set("serp", serpPageId);
      else params.delete("serp");
    });
  const closeKeyword = useCallback(
    () =>
      pushParams((params) => {
        params.delete("kw");
        params.delete("serp");
      }),
    [pushParams],
  );

  // Von Hand eingereihte Seiten gleich in diesem Fenster abarbeiten (sonst übernimmt der Cron)
  const driveRun = () => {
    if (!seo.driving) void seo.drive();
  };

  const improve = (pageIds: string[]) => {
    setRequested((current) => new Set([...current, ...pageIds]));
    void seo.startApply(pageIds, true);
  };

  const opportunities = useMemo(
    () => buildSeoOpportunities({ pages: seo.pages, keywordRows: keywords.report?.rows ?? [], research: research.research, cities: researchCities(seo.pages) }),
    [keywords.report, research.research, seo.pages],
  );
  const todos = useMemo(() => buildTodos(history.view, opportunities.opportunities), [history.view, opportunities]);

  // Potenzial und Suchvolumen je Seite für die Seitentabelle
  const potential = useMemo(() => {
    const map = new Map<string, PagePotential>();
    (research.research?.rows ?? []).forEach((row) => {
      if (!row.pageId || !row.volume) return;
      const entry = map.get(row.pageId) ?? { clicks: 0, valueEur: 0, summary: "", volume: 0 };
      map.set(row.pageId, { ...entry, volume: entry.volume + row.volume });
    });
    opportunities.opportunities.forEach((opportunity) => {
      if (!opportunity.pageId) return;
      const entry = map.get(opportunity.pageId) ?? { clicks: 0, valueEur: 0, summary: "", volume: 0 };
      map.set(opportunity.pageId, { ...entry, clicks: opportunity.potentialClicks, valueEur: opportunity.valueEur, summary: opportunity.summary });
    });
    return map;
  }, [opportunities, research.research]);

  const handlers: OpportunityHandlers = {
    userId: userid,
    pages: seo.pages,
    run: seo.run,
    requested,
    // Läuft schon eine Umsetzung, werden die Seiten angehängt
    improveDisabled: seo.busy !== null,
    landingBusy: research.busy,
    onImprove: improve,
    onLanding: (keyword, serviceKey) => void research.createLanding(keyword, serviceKey),
    onViewGaps: () => navigate("rankings", { view: "queries", filter: "noPage" }),
  };

  const pageCounts = useMemo(() => {
    const counts: Partial<Record<SeoPageType | "all", number>> = { all: 0 };
    seo.pages.filter((page) => page.inSitemap).forEach((page) => {
      counts.all = (counts.all ?? 0) + 1;
      counts[page.pageType] = (counts[page.pageType] ?? 0) + 1;
    });
    return counts;
  }, [seo.pages]);

  const badges = useMemo(() => {
    const counts = keywords.report ? keywordCounts(keywords.report.rows) : null;
    const maps = seo.summary?.mapsVisibility;
    return {
      competitors: maps?.checked ? `Maps ${maps.visible}/${maps.checked}` : undefined,
      tasks: counts?.chances ? `${counts.chances} Chancen` : undefined,
      ...(seo.run?.status === "running" ? { pages: "läuft" } : {}),
    } satisfies Partial<Record<SeoTab, string>>;
  }, [keywords.report, seo.run?.status, seo.summary]);

  const error = seo.error || research.error;
  const message = seo.message || research.message;

  return (
    <main className='mx-auto w-full max-w-7xl space-y-4 pb-12'>
      <header>
        <h1 className='text-3xl font-bold text-slate-950'>SEO-Center</h1>
        <p className='mt-1 max-w-3xl text-sm leading-6 text-slate-600'>
          Sichtbarkeit, Rankings, SERPs und Konkurrenz Woche für Woche. Plätze und Klicks aus der Google Search Console, Google-Ergebnisse und Suchvolumen über DataForSEO.
        </p>
      </header>

      <SeoTabs active={tab} badges={badges} onSelect={(next) => navigate(next)} />

      {!seo.ownerId && <p role='alert' className='rounded-lg bg-red-50 p-4 text-sm text-red-700'>NEXT_PUBLIC_OWNERID ist nicht gesetzt.</p>}
      {error && <p role='alert' className='rounded-lg bg-red-50 p-4 text-sm text-red-700'>{error}</p>}
      {message && <p role='status' className='rounded-lg bg-emerald-50 p-4 text-sm text-emerald-800'>{message}</p>}

      <SeoActivityBar
        run={seo.run}
        driving={seo.driving}
        busy={seo.busy}
        onPause={seo.stop}
        onResume={() => void seo.resume()}
        onDrive={() => void seo.drive()}
        onDetails={() => navigate("autopilot")}
      />

      {INSIGHT_TABS.has(tab) && !(tab === "rankings" && rankingsView !== "rankings") && (
        <div className='flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5'>
          {insights.data && selection ? (
            <WeekPicker data={insights.data} selection={selection} onChange={setWeek} />
          ) : (
            <span className='text-sm text-slate-500'>{insights.loading ? "Auswertung wird geladen …" : "Noch keine Wochen mit Daten."}</span>
          )}
          {insights.data && (
            <span className='text-xs text-slate-500'>
              Stand {new Date(insights.data.computedAt).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
              {insights.loading && " – wird aktualisiert …"}
            </span>
          )}
        </div>
      )}
      {(INSIGHT_TABS.has(tab) || tab === "serps") && insights.error && <p role='alert' className='rounded-lg bg-red-50 p-4 text-sm text-red-700'>{insights.error}</p>}

      {seo.loading ? (
        <p className='flex items-center gap-2 text-slate-600'><LoaderCircle className='animate-spin' size={18} /> Wird geladen …</p>
      ) : (
        <>
          {(INSIGHT_TABS.has(tab) || tab === "serps") && !insights.data && insights.loading && (
            <p className='flex items-center gap-2 text-slate-600'><LoaderCircle className='animate-spin' size={18} /> Auswertung wird berechnet …</p>
          )}

          {tab === "overview" && insights.data && selection && (
            <InsightsOverview data={insights.data} selection={selection} todos={todos} onNavigate={(next) => navigate(next)} onOpenKeyword={showKeyword} onSelectWeek={(index) => setWeek(insights.data!.weeks[index].key, selection.vs)} />
          )}

          {tab === "rankings" && (
            <div className='space-y-4'>
              <div role='tablist' aria-label='Keyword-Ansicht' className='inline-flex flex-wrap rounded-lg border border-slate-200 bg-white p-1'>
                {(
                  [
                    { key: "rankings", label: "Rankings je Woche" },
                    { key: "queries", label: "Chancen aus Suchanfragen" },
                    { key: "research", label: "Neue Keywords finden" },
                  ] as const
                ).map((entry) => (
                  <button
                    key={entry.key}
                    type='button'
                    role='tab'
                    aria-selected={rankingsView === entry.key}
                    onClick={() => navigate("rankings", { view: entry.key })}
                    className={`rounded-md px-4 py-2 text-sm font-semibold ${rankingsView === entry.key ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`}>
                    {entry.label}
                  </button>
                ))}
              </div>
              {rankingsView === "rankings" && insights.data && selection && (
                <RankingsTable key={rankingFilterParam ?? "all"} data={insights.data} selection={selection} initialFilter={isRankingFilter(rankingFilterParam) ? rankingFilterParam : "all"} onOpenKeyword={showKeyword} />
              )}
              {rankingsView === "research" && (
                <SeoResearchPanel
                  research={research.research}
                  loading={research.loading}
                  busy={research.busy}
                  pages={seo.pages}
                  userId={userid}
                  run={seo.run}
                  improveDisabled={seo.busy !== null}
                  onRefresh={() => void research.refresh()}
                  onImprove={improve}
                  onLanding={(keyword, serviceKey) => void research.createLanding(keyword, serviceKey)}
                />
              )}
              {rankingsView === "queries" && (
                <SeoKeywordsPanel
                  report={keywords.report}
                  loading={keywords.loading}
                  error={keywords.error}
                  pages={seo.pages}
                  userId={userid}
                  filter={keywordFilter}
                  scope={keywordScope}
                  onFilter={(filter) => navigateKeywords(filter, keywordScope)}
                  onScope={(scope) => navigateKeywords(keywordFilter, scope)}
                  onReload={keywords.reload}
                  run={seo.run}
                  // Immer frisch analysieren (aktuelle Suchanfragen)
                  improveDisabled={seo.busy !== null}
                  onImprove={improve}
                />
              )}
            </div>
          )}

          {tab === "serps" && insights.data && <SerpsPanel data={insights.data} onOpenKeyword={showKeyword} />}

          {tab === "weekly" && insights.data && selection && (
            <WeeklyReport data={insights.data} selection={selection} userId={userid} onOpenKeyword={showKeyword} onShowRankings={(filter) => navigate("rankings", { rankingFilter: filter })} />
          )}

          {tab === "competitors" && (
            <div className='space-y-6'>
              {insights.data && selection && <CompetitorsPanel data={insights.data} selection={selection} onOpenKeyword={showKeyword} />}
              {seo.summary && <SeoMapsVisibility maps={seo.summary.mapsVisibility} userId={userid} />}
              <SeoSummaryPanel summary={seo.summary} userId={userid} busy={seo.busy === "summary"} onRefresh={() => void seo.refreshSummary()} />
            </div>
          )}

          {tab === "pages" &&
            (seo.pages.length > 0 ? (
              <SeoPagesTable
                pages={seo.pages}
                potential={potential}
                rowsByPage={history.rowsByPage}
                userId={userid}
                // Läuft schon eine Umsetzung, werden die Seiten angehängt
                applyDisabled={seo.busy !== null}
                applying={seo.busy === "apply"}
                onSaveKeyword={(pageId, keyword) => void seo.saveKeyword(pageId, keyword)}
                onApply={(pageIds, forceAudit) => void seo.startApply(pageIds, forceAudit)}
              />
            ) : (
              <p className='rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-sm text-slate-600'>
                Noch keine Seiten erfasst – unter „Automatik“ die Sitemap einlesen.
              </p>
            ))}

          {tab === "tasks" && (
            <SeoToday
              history={history}
              todos={todos}
              pages={seo.pages}
              summary={seo.summary}
              keywords={keywords.report}
              research={research.research}
              handlers={handlers}
              onNavigate={navigate}
            />
          )}

          {tab === "autopilot" && (
            <div className='space-y-6'>
              <SeoMoneyLoopPanel userId={userid} onChanged={() => void seo.refresh()} onQueued={driveRun} />
              <SeoAutopilotPanel userId={userid} onChanged={() => void seo.refresh()} onQueued={driveRun} />
              {history.view && <SeoSettingsPanel view={history.view} reload={() => void history.reload()} />}
              <details className='group rounded-xl border border-slate-200 bg-white' open={!seo.pages.length || seo.run?.status === "running"}>
                <summary className='flex cursor-pointer list-none items-center gap-2 p-4 font-semibold text-slate-800'>
                  <Settings2 className='h-4 w-4' /> Sitemap einlesen und viele Seiten auf einmal analysieren
                  <span className='font-normal text-slate-500 group-open:hidden'>– aufklappen</span>
                </summary>
                <div className='border-t border-slate-100'>
                  <SeoRunPanel
                    run={seo.run}
                    busy={seo.busy}
                    driving={seo.driving}
                    progress={seo.progress}
                    pageCounts={pageCounts}
                    onSync={() => void seo.sync()}
                    onStart={(pageType, onlyUnaudited) => void seo.start(pageType, onlyUnaudited)}
                    onPause={seo.stop}
                    onResume={() => void seo.resume()}
                    onDrive={() => void seo.drive()}
                  />
                </div>
              </details>
            </div>
          )}
        </>
      )}

      {openKeyword && insights.data && selection && (
        <KeywordDrawer data={insights.data} selection={selection} keyword={openKeyword} serpPageId={searchParams.get("serp")} userId={userid} onClose={closeKeyword} />
      )}
    </main>
  );
}
