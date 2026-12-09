"use client";

import type { SeoPageType } from "@/types/seo/SeoCenter";
import { LoaderCircle } from "lucide-react";
import { useParams } from "next/navigation";
import { useMemo } from "react";
import SeoAutopilotPanel from "./_components/SeoAutopilotPanel";
import SeoPagesTable from "./_components/SeoPagesTable";
import SeoPerformancePanel from "./_components/SeoPerformancePanel";
import SeoRunPanel from "./_components/SeoRunPanel";
import SeoSummaryPanel from "./_components/SeoSummaryPanel";
import { useSeoCenter } from "./_components/useSeoCenter";

export default function SeoCenterPage() {
  const { userid } = useParams<{ userid: string }>();
  const seo = useSeoCenter();
  const pageCounts = useMemo(() => {
    const counts: Partial<Record<SeoPageType | "all", number>> = { all: 0 };
    seo.pages.filter((page) => page.inSitemap).forEach((page) => {
      counts.all = (counts.all ?? 0) + 1;
      counts[page.pageType] = (counts[page.pageType] ?? 0) + 1;
    });
    return counts;
  }, [seo.pages]);

  return (
    <main className='mx-auto w-full max-w-7xl space-y-6 pb-12'>
      <header>
        <p className='text-xs font-semibold uppercase tracking-wider text-blue-700'>Local SEO</p>
        <h1 className='mt-2 text-3xl font-bold text-slate-950'>SEO-Center</h1>
        <p className='mt-3 max-w-3xl text-sm leading-6 text-slate-600'>
          Alle Seiten aus der Sitemap mit Ziel-Keyword, Google-Position, Analyse gegen die Top 10 und
          KI-Verbesserungen, die du direkt übernehmen kannst.
        </p>
      </header>

      {!seo.ownerId && (
        <p role='alert' className='rounded-lg bg-red-50 p-4 text-sm text-red-700'>NEXT_PUBLIC_OWNERID ist nicht gesetzt.</p>
      )}
      {seo.error && <p role='alert' className='rounded-lg bg-red-50 p-4 text-sm text-red-700'>{seo.error}</p>}
      {seo.message && <p role='status' className='rounded-lg bg-emerald-50 p-4 text-sm text-emerald-800'>{seo.message}</p>}

      {seo.loading ? (
        <p className='flex items-center gap-2 text-slate-600'><LoaderCircle className='animate-spin' size={18} /> Wird geladen …</p>
      ) : (
        <>
          <SeoAutopilotPanel userId={userid} onChanged={() => void seo.refresh()} />
          <SeoPerformancePanel performance={seo.performance} loading={seo.performanceLoading} onRefresh={() => void seo.loadPerformance(true)} />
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
          <SeoSummaryPanel summary={seo.summary} userId={userid} busy={seo.busy === "summary"} onRefresh={() => void seo.refreshSummary()} />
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
            <p className='rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-sm text-slate-600'>
              Noch keine Seiten – klicke auf „Sitemap einlesen“.
            </p>
          )}
        </>
      )}
    </main>
  );
}
