"use client";

import { getSeoAutopilotAction, resumeSeoAutopilotAction, startSeoAutopilotAction, stopSeoAutopilotAction } from "@/actions/seoCenterActions";
import { getAdminIdToken } from "@/lib/adminIdToken";
import type { SeoAutopilotRun, SeoAutopilotSettings } from "@/types/seo/SeoAutopilot";
import { useCallback, useEffect, useRef, useState } from "react";
import { driveWorkers } from "./driveWorkers";
import { SEO_OWNER_ID } from "./useSeoCenter";

/** Parallele Worker im Browser für den Autopiloten. */
const AUTOPILOT_WORKERS = 10;

export function useSeoAutopilot(onChanged?: () => void) {
  const ownerId = SEO_OWNER_ID;
  const [autopilot, setAutopilot] = useState<SeoAutopilotRun | null>(null);
  const [busy, setBusy] = useState(false);
  const [driving, setDriving] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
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
      workers: AUTOPILOT_WORKERS,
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

  async function stop() {
    stopRef.current = true;
    setBusy(true);
    const result = await stopSeoAutopilotAction({ token: await getAdminIdToken(), ownerId });
    if (!result.success) setError(result.error);
    await load();
    setBusy(false);
  }

  return { autopilot, busy, driving, progress, error, start, resume, stop, drive };
}
