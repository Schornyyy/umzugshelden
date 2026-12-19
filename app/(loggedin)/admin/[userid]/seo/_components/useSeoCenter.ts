"use client";

import {
  getSeoCenterOverview,
  getSeoPerformanceAction,
  refreshSeoSiteSummary,
  setSeoPageKeyword,
  setSeoRunRunning,
  startSeoAnalysis,
  startSeoApply,
  syncSeoSitemap,
} from "@/actions/seoCenterActions";
import { getAdminIdToken } from "@/lib/adminIdToken";
import type { SeoCenterPage, SeoCenterRun, SeoPageType, SeoPerformance, SeoSiteSummary } from "@/types/seo/SeoCenter";
import { useCallback, useEffect, useRef, useState } from "react";
import { driveWorkers } from "./driveWorkers";

/** SEO-Daten gehören der Website-Owner-ID (wie Stadtseiten), nicht dem Benutzerkonto. */
export const SEO_OWNER_ID = process.env.NEXT_PUBLIC_OWNERID?.trim() ?? "";

type ActionResponse = { success: boolean; error?: string };

/**
 * Parallele Worker im Browser (× 6 Seiten je Schritt = 30 Seiten gleichzeitig).
 * Mehr bringt nichts: DataForSEO verarbeitet nur begrenzt viele Live-Abfragen gleichzeitig.
 */
export const SEO_PARALLEL_WORKERS = 5;

export function useSeoCenter() {
  const ownerId = SEO_OWNER_ID;
  const [pages, setPages] = useState<SeoCenterPage[]>([]);
  const [run, setRun] = useState<SeoCenterRun | null>(null);
  const [summary, setSummary] = useState<SeoSiteSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [driving, setDriving] = useState(false);
  const [progress, setProgress] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [performance, setPerformance] = useState<SeoPerformance | null>(null);
  const [performanceLoading, setPerformanceLoading] = useState(true);
  const stopRef = useRef(false);

  const loadPerformance = useCallback(
    async (force = false) => {
      if (!ownerId) return;
      setPerformanceLoading(true);
      try {
        const result = await getSeoPerformanceAction({ token: await getAdminIdToken(), ownerId, force });
        if (result.success) setPerformance(result.data);
        else setError(result.error);
      } finally {
        setPerformanceLoading(false);
      }
    },
    [ownerId],
  );

  const refresh = useCallback(async () => {
    if (!ownerId) return;
    const result = await getSeoCenterOverview({ token: await getAdminIdToken(), ownerId });
    if (result.success) {
      setPages(result.data.pages);
      setRun(result.data.run);
      setSummary(result.data.summary);
    } else {
      setError(result.error);
    }
    setLoading(false);
  }, [ownerId]);

  useEffect(() => {
    void refresh().catch((caught) => setError(String(caught)));
    void loadPerformance().catch((caught) => setError(String(caught)));
    return () => {
      stopRef.current = true;
    };
  }, [loadPerformance, refresh]);

  async function act<T extends ActionResponse>(label: string, action: (token: string) => Promise<T>, onSuccess?: (result: T) => void) {
    setBusy(label);
    setError("");
    setMessage("");
    try {
      const result = await action(await getAdminIdToken());
      if (!result.success) setError(result.error ?? "Aktion fehlgeschlagen.");
      else onSuccess?.(result);
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Aktion fehlgeschlagen.");
    } finally {
      setBusy(null);
    }
  }

  /**
   * Arbeitet den Lauf mit mehreren parallelen Workern ab, solange das Fenster offen ist
   * (sonst übernimmt der Cron). Jeder Worker bearbeitet je Schritt mehrere Seiten.
   */
  async function drive() {
    stopRef.current = false;
    setDriving(true);
    await driveWorkers({
      endpoint: "/api/admin/seo-center",
      ownerId,
      workers: SEO_PARALLEL_WORKERS,
      shouldStop: () => stopRef.current,
      onMessage: setProgress,
      onTick: () => void refresh(),
    });
    await refresh();
    setDriving(false);
    setProgress("");
  }

  return {
    ownerId,
    pages,
    run,
    summary,
    performance,
    performanceLoading,
    loadPerformance,
    loading,
    busy,
    driving,
    progress,
    message,
    error,
    refresh,
    stop: () => {
      stopRef.current = true;
      void act("pause", (token) => setSeoRunRunning({ token, ownerId, running: false }));
    },
    resume: () => act("resume", (token) => setSeoRunRunning({ token, ownerId, running: true }), () => void drive()),
    drive,
    sync: () =>
      act("sync", (token) => syncSeoSitemap({ token, ownerId }), (result) => {
        if ("data" in result && result.data) {
          const data = result.data as { total: number; created: number; aiKeywords: number; removed: number };
          setMessage(`Sitemap: ${data.total} Seiten (${data.created} neu, ${data.aiKeywords} KI-Keywords, ${data.removed} nicht mehr in der Sitemap).`);
        }
      }),
    start: (pageType: SeoPageType | "all", onlyUnaudited: boolean) =>
      act("start", (token) => startSeoAnalysis({ token, ownerId, pageType, onlyUnaudited }), () => void drive()),
    startApply: (pageIds: string[], forceAudit = false) =>
      act("apply", (token) => startSeoApply({ token, ownerId, pageIds, forceAudit }), (result) => {
        const added = "data" in result ? Number(result.data) : 0;
        setMessage(added ? `${added === 1 ? "1 Seite wird" : `${added} Seiten werden`} analysiert und verbessert – den Fortschritt zeigt die Leiste oben.` : "Die Seiten sind bereits in Arbeit.");
        if (!driving) void drive();
      }),
    refreshSummary: () => act("summary", (token) => refreshSeoSiteSummary({ token, ownerId })),
    saveKeyword: (pageId: string, keyword: string) =>
      act("keyword", (token) => setSeoPageKeyword({ token, ownerId, pageId, keyword })),
  };
}
