"use client";

import { getSeoHistoryOverviewAction } from "@/actions/seoHistoryActions";
import type { HistoryOverviewView, OverviewRow } from "@/types/seo/SeoHistory";
import { useCallback, useEffect, useMemo, useState } from "react";
import { authInput } from "./historyUi";

/**
 * Vorberechneter Verlauf (Search-Console-Archiv, Ursachen, Aufgaben) – einmal laden,
 * von „Heute“, „Seiten“, „Veränderungen“ und den Einstellungen gemeinsam nutzen.
 */
export function useSeoHistory() {
  const [view, setView] = useState<HistoryOverviewView | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    try {
      const result = await getSeoHistoryOverviewAction(await authInput());
      if (result.success) {
        setView(result.data);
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

  // Je Seite: Veränderung (28 Tage) und nächste Aufgabe – für die Seitentabelle
  const rowsByPage = useMemo(() => new Map<string, OverviewRow>((view?.overview?.rows ?? []).map((row) => [row.pageId, row])), [view]);

  return { view, error, loading, reload, rowsByPage };
}

export type SeoHistoryState = ReturnType<typeof useSeoHistory>;
