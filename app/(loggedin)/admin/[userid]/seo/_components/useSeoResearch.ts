"use client";

import { createSeoLandingTopicAction, getSeoKeywordResearchAction, refreshSeoKeywordResearchAction } from "@/actions/seoCenterActions";
import { getAdminIdToken } from "@/lib/adminIdToken";
import type { CityServiceKey } from "@/types/city/CityServicePage";
import type { SeoKeywordResearch } from "@/types/seo/SeoKeywordResearch";
import { useCallback, useEffect, useState } from "react";
import { SEO_OWNER_ID } from "./useSeoCenter";

/** Keyword-Recherche (Suchvolumen je Leistung und Ort) laden, neu ausführen und neue Themen anlegen. */
export function useSeoResearch(accountId: string) {
  const [research, setResearch] = useState<SeoKeywordResearch | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    if (!SEO_OWNER_ID) return;
    setLoading(true);
    try {
      const result = await getSeoKeywordResearchAction({ token: await getAdminIdToken(), ownerId: SEO_OWNER_ID });
      if (result.success) setResearch(result.data);
      else setError(result.error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const refresh = async () => {
    setBusy("refresh");
    setError("");
    setMessage("");
    try {
      const result = await refreshSeoKeywordResearchAction({ token: await getAdminIdToken(), ownerId: SEO_OWNER_ID });
      if (result.success) {
        setResearch(result.data);
        setMessage(`Recherche fertig: ${result.data.checked.toLocaleString("de-DE")} Keywords geprüft, ${result.data.rows.length.toLocaleString("de-DE")} mit Nachfrage (Kosten ${result.data.cost.toLocaleString("de-DE", { minimumFractionDigits: 2 })} $).`);
      } else setError(result.error);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Recherche fehlgeschlagen.");
    } finally {
      setBusy(null);
    }
  };

  const createLanding = async (keyword: string, serviceKey: CityServiceKey) => {
    setBusy(`landing:${keyword}`);
    setError("");
    setMessage("");
    try {
      const result = await createSeoLandingTopicAction({ token: await getAdminIdToken(), ownerId: SEO_OWNER_ID, accountId, keyword, serviceKey });
      if (result.success) {
        setMessage(`Kampagne „${result.data.keyword}“ angelegt: ${result.data.cityCount} Landingpages werden erstellt. Unter Page-Builder → Landingpages siehst du den Fortschritt und gibst die Seiten frei.`);
        return true;
      }
      setError(result.error);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Landingpages konnten nicht angelegt werden.");
    } finally {
      setBusy(null);
    }
    return false;
  };

  return { research, loading, busy, error, message, refresh, createLanding };
}
