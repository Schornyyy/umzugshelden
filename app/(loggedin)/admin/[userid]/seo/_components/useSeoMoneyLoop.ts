"use client";

import {
  checkSeoMoneyRanksAction,
  getSeoMoneyLoopAction,
  improveSeoMoneyPageAction,
  previewSeoMoneyCandidatesAction,
  runSeoMoneyLoopNowAction,
  saveSeoMoneyLoopSettingsAction,
  updateSeoMoneyChangeAction,
} from "@/actions/seoCenterActions";
import { getAdminIdToken } from "@/lib/adminIdToken";
import type { MoneyCandidate } from "@/lib/seoMoneyLoopPlan";
import type { SeoMoneyLoopChange, SeoMoneyLoopSettings, SeoMoneyLoopState } from "@/types/seo/SeoMoneyLoop";
import { useCallback, useEffect, useState } from "react";
import { SEO_OWNER_ID } from "./useSeoCenter";

type Result<T> = { success: true; data: T } | { success: false; error: string };
type Auth = { token: string; ownerId: string };

/**
 * Zustand und Steuerung der Money-Page-Automatik – automatisch oder jeder Schritt von Hand.
 * `busy` ist eine Kennung der laufenden Aktion (z. B. "improve:<pageId>").
 */
export function useSeoMoneyLoop(onChanged?: () => void, onQueued?: () => void) {
  const [state, setState] = useState<SeoMoneyLoopState | null>(null);
  const [candidates, setCandidates] = useState<MoneyCandidate[] | null>(null);
  const [busy, setBusy] = useState<string | null>("load");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const call = useCallback(async <T,>(kind: string, action: (auth: Auth) => Promise<Result<T>>, onSuccess?: (data: T) => void) => {
    if (!SEO_OWNER_ID) return;
    setBusy(kind);
    setError("");
    setMessage("");
    try {
      const result = await action({ token: await getAdminIdToken(), ownerId: SEO_OWNER_ID });
      if (!result.success) setError(result.error);
      else onSuccess?.(result.data);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Aktion fehlgeschlagen.");
    } finally {
      setBusy(null);
    }
  }, []);

  useEffect(() => {
    void call("load", getSeoMoneyLoopAction, setState);
  }, [call]);

  /** Nach einer Umsetzung: Zustand übernehmen, Seitenliste neu laden, Worker starten. */
  const afterQueue = (data: SeoMoneyLoopState) => {
    setState(data);
    onChanged?.();
    onQueued?.();
  };

  return {
    state,
    candidates,
    busy,
    error,
    message,
    save: (settings: SeoMoneyLoopSettings) => call("save", (auth) => saveSeoMoneyLoopSettingsAction({ ...auth, settings }), setState),
    runNow: () =>
      call("run", runSeoMoneyLoopNowAction, (data) => {
        afterQueue(data);
        setCandidates(null);
        setMessage(data.log[0]?.message ?? "Lauf abgeschlossen.");
      }),
    loadCandidates: () => call("candidates", previewSeoMoneyCandidatesAction, setCandidates),
    improve: (candidate: Pick<MoneyCandidate, "pageId" | "path" | "reason">) =>
      call(`improve:${candidate.pageId}`, (auth) => improveSeoMoneyPageAction({ ...auth, pageId: candidate.pageId, reason: candidate.reason || undefined }), (data) => {
        afterQueue(data);
        setCandidates((current) => current?.filter((entry) => entry.pageId !== candidate.pageId) ?? null);
        setMessage(`${candidate.path} wird überarbeitet.`);
      }),
    updateChange: (change: SeoMoneyLoopChange, action: "evaluate" | "revert") =>
      call(`${action}:${change.pageId}:${change.startedAt}`, (auth) => updateSeoMoneyChangeAction({ ...auth, pageId: change.pageId, startedAt: change.startedAt, action }), (data) => {
        setState(data);
        if (action === "revert") onChanged?.();
      }),
    checkRanks: () => call("ranks", checkSeoMoneyRanksAction, (checked) => {
      setMessage(`${checked} Money-Rankings geprüft.`);
      onChanged?.();
    }),
  };
}
