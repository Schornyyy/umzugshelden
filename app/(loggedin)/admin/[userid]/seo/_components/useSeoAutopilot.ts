"use client";

import {
  getSeoAutopilotAction,
  planSeoAutopilotAction,
  resumeSeoAutopilotAction,
  runSeoPlanItemAction,
  startSeoAutopilotAction,
  stopSeoAutopilotAction,
} from "@/actions/seoCenterActions";
import { getAdminIdToken } from "@/lib/adminIdToken";
import type { SeoAutopilotRun, SeoAutopilotSettings } from "@/types/seo/SeoAutopilot";
import { useCallback, useEffect, useRef, useState } from "react";
import { driveWorkers } from "./driveWorkers";
import { SEO_OWNER_ID, SEO_PARALLEL_WORKERS } from "./useSeoCenter";


/**
 * @param onChanged nach Änderungen (Seitenliste neu laden)
 * @param onQueued Seiten wurden zur Umsetzung eingereiht (z. B. Worker im Browser starten)
 */
export function useSeoAutopilot(onChanged?: () => void, onQueued?: () => void) {
  const ownerId = SEO_OWNER_ID;
  const [autopilot, setAutopilot] = useState<SeoAutopilotRun | null>(null);
  const [busy, setBusy] = useState(false);
  const [driving, setDriving] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  /** Planpunkt, der gerade angestoßen wird (kind:key). */
  const [itemBusy, setItemBusy] = useState<string | null>(null);
  const stopRef = useRef(false);

  const load = useCallback(async () => {
    if (!ownerId) return;
    const result = await getSeoAutopilotAction({ token: await getAdminIdToken(), ownerId });
    if (result.success) setAutopilot(result.data);
    else setError(result.error);
  }, [ownerId]);

  useEffect(() => {
    void load().catch((caught) => setError(String(caught)));
    return () => {
      stopRef.current = true;
    };
  }, [load]);

  // Läuft der Autopilot (z. B. über den Cron), regelmäßig aktualisieren
  useEffect(() => {
    if (autopilot?.status !== "running" || driving) return;
    const timer = window.setInterval(() => void load(), 10_000);
    return () => window.clearInterval(timer);
  }, [autopilot?.status, driving, load]);

  const drive = useCallback(async () => {
    stopRef.current = false;
    setDriving(true);
    await driveWorkers({
      endpoint: "/api/admin/seo-autopilot",
      ownerId,
      workers: SEO_PARALLEL_WORKERS,
      shouldStop: () => stopRef.current,
      onMessage: setProgress,
      onTick: () => {
        void load();
        onChanged?.();
      },
    });
    await load();
    onChanged?.();
    setDriving(false);
    setProgress("");
  }, [load, onChanged, ownerId]);

  /** Starten oder Fortsetzen; danach arbeiten die Worker in diesem Fenster. */
  async function launch(action: () => Promise<{ success: true; data: unknown } | { success: false; error: string }>) {
    setBusy(true);
    setError("");
    const result = await action();
    setBusy(false);
    if (!result.success) {
      setError(result.error);
      return;
    }
    await load();
    void drive();
  }

  const start = async (settings: SeoAutopilotSettings) => launch(async () => startSeoAutopilotAction({ token: await getAdminIdToken(), ownerId, settings }));
  const resume = async () => launch(async () => resumeSeoAutopilotAction({ token: await getAdminIdToken(), ownerId }));

  /** Nur den Plan erstellen – ohne Änderungen, ohne Worker. */
  async function plan(settings: SeoAutopilotSettings) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await planSeoAutopilotAction({ token: await getAdminIdToken(), ownerId, settings });
      if (!result.success) setError(result.error);
      else setMessage("Plan erstellt – nichts wurde geändert. Stoße die Punkte einzeln an oder setze den ganzen Plan um.");
      await load();
    } finally {
      setBusy(false);
    }
  }

  /** Einen Punkt des Plans von Hand umsetzen. */
  async function runItem(kind: "cannibal" | "improve" | "gap", key: string) {
    setItemBusy(`${kind}:${key}`);
    setError("");
    setMessage("");
    try {
      const result = await runSeoPlanItemAction({ token: await getAdminIdToken(), ownerId, kind, key });
      if (!result.success) {
        setError(result.error);
        return;
      }
      setMessage(result.data.message);
      await load();
      onChanged?.();
      if (result.data.queued) onQueued?.();
    } finally {
      setItemBusy(null);
    }
  }

  async function stop() {
    stopRef.current = true;
    setBusy(true);
    const result = await stopSeoAutopilotAction({ token: await getAdminIdToken(), ownerId });
    if (!result.success) setError(result.error);
    await load();
    setBusy(false);
  }

  return { autopilot, busy, driving, progress, error, message, itemBusy, start, plan, runItem, resume, stop, drive };
}
