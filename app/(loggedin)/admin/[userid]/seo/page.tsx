"use client";

import type { SeoKeywordFilter, SeoKeywordScope } from "@/lib/seoKeywordReport";
import { researchCities } from "@/lib/seoKeywordResearchPlan";
import { buildSeoOpportunities } from "@/lib/seoOpportunities";
import type { SeoPageType } from "@/types/seo/SeoCenter";
import { LoaderCircle, Settings2 } from "lucide-react";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import SeoActivityBar from "./_components/SeoActivityBar";
import SeoAutopilotPanel from "./_components/SeoAutopilotPanel";
import { KEYWORD_FILTERS, KEYWORD_SCOPES, keywordCounts } from "./_components/SeoKeywordsPanel";
import SeoKeywordsPanel from "./_components/SeoKeywordsPanel";
import SeoMapsVisibility from "./_components/SeoMapsVisibility";
import SeoMoneyLoopPanel from "./_components/SeoMoneyLoopPanel";
import SeoOpportunitiesPanel from "./_components/SeoOpportunitiesPanel";
import type { OpportunityHandlers } from "./_components/SeoOpportunityCard";
import SeoOverview, { type SeoNavigate } from "./_components/SeoOverview";
import SeoPagesTable, { type PagePotential } from "./_components/SeoPagesTable";
import SeoResearchPanel from "./_components/SeoResearchPanel";
import SeoRunPanel from "./_components/SeoRunPanel";
import SeoSummaryPanel from "./_components/SeoSummaryPanel";
import SeoTabs, { isSeoTab, type SeoTab } from "./_components/SeoTabs";
import { useSeoCenter } from "./_components/useSeoCenter";
import { useSeoKeywords } from "./_components/useSeoKeywords";
import { useSeoResearch } from "./_components/useSeoResearch";

const isKeywordFilter = (value: string | null): value is SeoKeywordFilter => KEYWORD_FILTERS.some((filter) => filter.key === value);
const isKeywordScope = (value: string | null): value is SeoKeywordScope => KEYWORD_SCOPES.some((scope) => scope.key === value);

export default function SeoCenterPage() {
  const { userid } = useParams<{ userid: string }>();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const seo = useSeoCenter();
  const keywords = useSeoKeywords();
  const research = useSeoResearch(userid);
  // Von Hand angestoßene Seiten – zeigen „wartet“, bis der Lauf sie erreicht
  const [requested, setRequested] = useState<Set<string>>(() => new Set());

  const tabParam = searchParams.get("tab");
  const filterParam = searchParams.get("filter");
  const tab: SeoTab = isSeoTab(tabParam) ? tabParam : "overview";
  const keywordFilter: SeoKeywordFilter = isKeywordFilter(filterParam) ? filterParam : "all";
  const scopeParam = searchParams.get("scope");
  // Standard: Anfragen mit Kaufabsicht – damit verdienen wir Geld
  const keywordScope: SeoKeywordScope = isKeywordScope(scopeParam) ? scopeParam : "money";
  const keywordView = searchParams.get("view") === "research" ? "research" : "queries";

  // Tab, Filter und Ansicht stehen in der URL: Zurück-Taste und Links funktionieren
  const navigate: SeoNavigate = useCallback(
    (nextTab, options = {}) => {
      const params = new URLSearchParams({ tab: nextTab });
      if (nextTab === "keywords" && options.view === "research") params.set("view", "research");
      if (nextTab === "keywords" && options.filter && options.filter !== "all") params.set("filter", options.filter);
      router.push(`${pathname}?${params}`, { scroll: false });
    },
    [pathname, router],
  );
  const navigateKeywords = (filter: SeoKeywordFilter, scope: SeoKeywordScope) => {
    const params = new URLSearchParams({ tab: "keywords" });
    if (filter !== "all") params.set("filter", filter);
    if (scope !== "money") params.set("scope", scope);
    router.push(`${pathname}?${params}`, { scroll: false });
  };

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

  // Potenzial und Suchvolumen je Seite für die Money-Pages-Tabelle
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
    onViewGaps: () => navigate("keywords", { filter: "noPage" }),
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
      chances: opportunities.opportunities.length ? String(opportunities.opportunities.length) : undefined,
      keywords: counts?.chances ? `${counts.chances} Chancen` : undefined,
      maps: maps?.checked ? `${maps.visible}/${maps.checked}` : undefined,
      ...(seo.run?.status === "running" ? { pages: "läuft" } : {}),
    };
  }, [keywords.report, opportunities.opportunities.length, seo.run?.status, seo.summary]);

  const error = seo.error || research.error;
  const message = seo.message || research.message;

  return (
    <main className='mx-auto w-full max-w-7xl space-y-4 pb-12'>
      <header>
        <p className='text-xs font-semibold uppercase tracking-wider text-blue-700'>Local SEO</p>
        <h1 className='mt-2 text-3xl font-bold text-slate-950'>SEO-Center</h1>
        <p className='mt-2 max-w-3xl text-sm leading-6 text-slate-600'>
          Mehr Anfragen über Google: Das SEO-Center findet, wo Kunden nach unseren Leistungen suchen, wo wir noch nicht gefunden werden und welche Seite das ändern kann – und verbessert sie auf
          Knopfdruck.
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
        onDetails={() => navigate("pages")}
      />

      {seo.loading ? (
        <p className='flex items-center gap-2 text-slate-600'><LoaderCircle className='animate-spin' size={18} /> Wird geladen …</p>
      ) : (
        <>
          {tab === "overview" && (
            <SeoOverview
              pages={seo.pages}
              summary={seo.summary}
              keywords={keywords.report}
              keywordsLoading={keywords.loading}
              research={research.research}
              opportunities={opportunities}
              handlers={handlers}
              performance={seo.performance}
              performanceLoading={seo.performanceLoading}
              onRefreshPerformance={() => void seo.loadPerformance(true)}
              onNavigate={navigate}
            />
          )}

          {tab === "chances" && (
            <SeoOpportunitiesPanel
              summary={opportunities}
              research={research.research}
              loading={keywords.loading || research.loading}
              handlers={handlers}
              onOpenResearch={() => navigate("keywords", { view: "research" })}
            />
          )}

          {tab === "pages" && (
            <div className='space-y-6'>
              {seo.pages.length > 0 ? (
                <SeoPagesTable
                  pages={seo.pages}
                  potential={potential}
                  userId={userid}
                  // Läuft schon eine Umsetzung, werden die Seiten angehängt
                  applyDisabled={seo.busy !== null}
                  applying={seo.busy === "apply"}
                  onSaveKeyword={(pageId, keyword) => void seo.saveKeyword(pageId, keyword)}
                  onApply={(pageIds, forceAudit) => void seo.startApply(pageIds, forceAudit)}
                />
              ) : (
                <p className='rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-sm text-slate-600'>Noch keine Seiten – unten „Sitemap einlesen“.</p>
              )}
              <details className='group rounded-xl border border-slate-200 bg-white' open={!seo.pages.length}>
                <summary className='flex cursor-pointer list-none items-center gap-2 p-4 font-semibold text-slate-800'>
                  <Settings2 className='h-4 w-4' /> Sitemap einlesen & viele Seiten auf einmal analysieren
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

          {tab === "keywords" && (
            <div className='space-y-4'>
              <div role='tablist' aria-label='Keyword-Ansicht' className='inline-flex rounded-lg border border-slate-200 bg-white p-1'>
                {(
                  [
                    { key: "queries", label: "Suchanfragen (Search Console)" },
                    { key: "research", label: "Keyword-Recherche (Suchvolumen)" },
                  ] as const
                ).map((entry) => (
                  <button
                    key={entry.key}
                    type='button'
                    role='tab'
                    aria-selected={keywordView === entry.key}
                    onClick={() => navigate("keywords", { view: entry.key === "research" ? "research" : undefined })}
                    className={`rounded-md px-4 py-2 text-sm font-semibold ${keywordView === entry.key ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`}>
                    {entry.label}
                  </button>
                ))}
              </div>
              {keywordView === "research" ? (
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
              ) : (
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

          {tab === "maps" &&
            (seo.summary ? (
              <SeoMapsVisibility maps={seo.summary.mapsVisibility} userId={userid} />
            ) : (
              <p className='rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-sm text-slate-600'>Noch keine Auswertung – im Tab „Konkurrenz“ erstellen.</p>
            ))}

          {tab === "analysis" && <SeoSummaryPanel summary={seo.summary} userId={userid} busy={seo.busy === "summary"} onRefresh={() => void seo.refreshSummary()} />}

          {tab === "autopilot" && (
            <div className='space-y-6'>
              <SeoMoneyLoopPanel userId={userid} onChanged={() => void seo.refresh()} onQueued={driveRun} />
              <SeoAutopilotPanel userId={userid} onChanged={() => void seo.refresh()} onQueued={driveRun} />
            </div>
          )}
        </>
      )}
    </main>
  );
}
