"use client";

import type { SeoKeywordFilter, SeoKeywordScope } from "@/lib/seoKeywordReport";
import type { SeoPageType } from "@/types/seo/SeoCenter";
import { LoaderCircle } from "lucide-react";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo } from "react";
import SeoAutopilotPanel from "./_components/SeoAutopilotPanel";
import { KEYWORD_FILTERS, KEYWORD_SCOPES, keywordCounts } from "./_components/SeoKeywordsPanel";
import SeoKeywordsPanel from "./_components/SeoKeywordsPanel";
import SeoMapsVisibility from "./_components/SeoMapsVisibility";
import SeoMoneyLoopPanel from "./_components/SeoMoneyLoopPanel";
import SeoOverview from "./_components/SeoOverview";
import SeoPagesTable from "./_components/SeoPagesTable";
import SeoRunPanel from "./_components/SeoRunPanel";
import SeoSummaryPanel from "./_components/SeoSummaryPanel";
import SeoTabs, { isSeoTab, type SeoTab } from "./_components/SeoTabs";
import { useSeoCenter } from "./_components/useSeoCenter";
import { useSeoKeywords } from "./_components/useSeoKeywords";

const isKeywordFilter = (value: string | null): value is SeoKeywordFilter => KEYWORD_FILTERS.some((filter) => filter.key === value);
const isKeywordScope = (value: string | null): value is SeoKeywordScope => KEYWORD_SCOPES.some((scope) => scope.key === value);

export default function SeoCenterPage() {
  const { userid } = useParams<{ userid: string }>();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const seo = useSeoCenter();
  const keywords = useSeoKeywords();

  const tabParam = searchParams.get("tab");
  const filterParam = searchParams.get("filter");
  const tab: SeoTab = isSeoTab(tabParam) ? tabParam : "overview";
  const keywordFilter: SeoKeywordFilter = isKeywordFilter(filterParam) ? filterParam : "all";
  const scopeParam = searchParams.get("scope");
  // Standard: Anfragen mit Kaufabsicht – damit verdienen wir Geld
  const keywordScope: SeoKeywordScope = isKeywordScope(scopeParam) ? scopeParam : "money";

  // Tab und Filter stehen in der URL: Zurück-Taste und Links funktionieren
  const navigate = useCallback(
    (nextTab: SeoTab, filter?: SeoKeywordFilter, scope?: SeoKeywordScope) => {
      const params = new URLSearchParams({ tab: nextTab });
      if (nextTab === "keywords" && filter && filter !== "all") params.set("filter", filter);
      if (nextTab === "keywords" && scope && scope !== "money") params.set("scope", scope);
      router.push(`${pathname}?${params}`, { scroll: false });
    },
    [pathname, router],
  );

  // Von Hand eingereihte Seiten gleich in diesem Fenster abarbeiten (sonst übernimmt der Cron)
  const driveRun = () => {
    if (!seo.driving) void seo.drive();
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
      pages: pageCounts.all ? String(pageCounts.all) : undefined,
      keywords: counts?.chances ? `${counts.chances} Chancen` : undefined,
      maps: maps?.checked ? `${maps.visible}/${maps.checked}` : undefined,
      ...(seo.run?.status === "running" ? { pages: "läuft" } : {}),
    };
  }, [keywords.report, pageCounts.all, seo.run?.status, seo.summary]);

  return (
    <main className='mx-auto w-full max-w-7xl space-y-4 pb-12'>
      <header>
        <p className='text-xs font-semibold uppercase tracking-wider text-blue-700'>Local SEO</p>
        <h1 className='mt-2 text-3xl font-bold text-slate-950'>SEO-Center</h1>
        <p className='mt-2 max-w-3xl text-sm leading-6 text-slate-600'>
          Rankings, Keywords, Google Maps und Konkurrenz an einem Ort – mit konkreten nächsten Schritten und KI-Verbesserungen, die du direkt übernehmen kannst.
        </p>
      </header>

      <SeoTabs active={tab} badges={badges} onSelect={(next) => navigate(next)} />

      {!seo.ownerId && <p role='alert' className='rounded-lg bg-red-50 p-4 text-sm text-red-700'>NEXT_PUBLIC_OWNERID ist nicht gesetzt.</p>}
      {seo.error && <p role='alert' className='rounded-lg bg-red-50 p-4 text-sm text-red-700'>{seo.error}</p>}
      {seo.message && <p role='status' className='rounded-lg bg-emerald-50 p-4 text-sm text-emerald-800'>{seo.message}</p>}

      {seo.loading ? (
        <p className='flex items-center gap-2 text-slate-600'><LoaderCircle className='animate-spin' size={18} /> Wird geladen …</p>
      ) : (
        <>
          {tab === "overview" && (
            <SeoOverview
              pages={seo.pages}
              summary={seo.summary}
              run={seo.run}
              keywords={keywords.report}
              keywordsLoading={keywords.loading}
              performance={seo.performance}
              performanceLoading={seo.performanceLoading}
              onRefreshPerformance={() => void seo.loadPerformance(true)}
              onNavigate={navigate}
            />
          )}

          {tab === "pages" && (
            <div className='space-y-6'>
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
              {seo.pages.length > 0 ? (
                <SeoPagesTable
                  pages={seo.pages}
                  userId={userid}
                  applyDisabled={seo.busy !== null || seo.run?.status === "running"}
                  applying={seo.busy === "apply"}
                  onSaveKeyword={(pageId, keyword) => void seo.saveKeyword(pageId, keyword)}
                  onApply={(pageIds) => void seo.startApply(pageIds)}
                />
              ) : (
                <p className='rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-sm text-slate-600'>Noch keine Seiten – klicke auf „Sitemap einlesen“.</p>
              )}
            </div>
          )}

          {tab === "keywords" && (
            <SeoKeywordsPanel
              report={keywords.report}
              loading={keywords.loading}
              error={keywords.error}
              pages={seo.pages}
              userId={userid}
              filter={keywordFilter}
              scope={keywordScope}
              onFilter={(filter) => navigate("keywords", filter, keywordScope)}
              onScope={(scope) => navigate("keywords", keywordFilter, scope)}
              onReload={keywords.reload}
            />
          )}

          {tab === "maps" &&
            (seo.summary ? (
              <SeoMapsVisibility maps={seo.summary.mapsVisibility} userId={userid} />
            ) : (
              <p className='rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-sm text-slate-600'>
                Noch keine Gesamtanalyse – unter „Analyse &amp; Konkurrenz“ erstellen.
              </p>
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
