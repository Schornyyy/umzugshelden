"use client";

import { getSeoKeywordsAction } from "@/actions/seoCenterActions";
import { getAdminIdToken } from "@/lib/adminIdToken";
import type { SeoKeywordReport } from "@/types/seo/SeoCenter";
import { useCallback, useEffect, useState } from "react";
import { SEO_OWNER_ID } from "./useSeoCenter";

/** Keyword-Übersicht aus der Search Console (serverseitig 6 h zwischengespeichert). */
export function useSeoKeywords() {
  const [report, setReport] = useState<SeoKeywordReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async (force = false) => {
    if (!SEO_OWNER_ID) return;
    setLoading(true);
    setError("");
    try {
      const result = await getSeoKeywordsAction({ token: await getAdminIdToken(), ownerId: SEO_OWNER_ID, force });
      if (result.success) setReport(result.data);
      else setError(result.error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return { report, loading, error, reload: () => void load(true) };
}
