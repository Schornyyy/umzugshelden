"use client";

import { getSeoInsightsAction } from "@/actions/seoHistoryActions";
import type { SeoInsights } from "@/types/seo/SeoInsights";
import { useCallback, useEffect, useState } from "react";
import { authInput } from "../history/historyUi";

/** Wöchentliche Auswertung – einmal laden, von Übersicht, Rankings, SERPs, Wochenvergleich und Konkurrenz gemeinsam nutzen. */
export function useSeoInsights() {
  const [data, setData] = useState<SeoInsights | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const result = await getSeoInsightsAction(await authInput());
      if (result.success) {
        setData(result.data);
        setError("");
      } else {
        setError(result.error);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, error, loading, reload };
}

export type SeoInsightsState = ReturnType<typeof useSeoInsights>;
