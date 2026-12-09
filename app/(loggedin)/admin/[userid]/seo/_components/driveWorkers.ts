import { getAdminIdToken } from "@/lib/adminIdToken";

type StepResponse = { success?: boolean; pending?: boolean; idle?: boolean; message?: string; error?: string };

/**
 * Ruft einen Schritt-Endpunkt mit mehreren parallelen Workern auf, bis nichts mehr
 * zu tun ist oder `shouldStop()` wahr wird. `idle` = kurz warten (andere Worker arbeiten).
 */
export async function driveWorkers(options: {
  endpoint: string;
  ownerId: string;
  workers: number;
  shouldStop: () => boolean;
  onMessage: (message: string) => void;
  onTick?: () => void;
}) {
  const sleep = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));
  let lastTick = 0;
  const worker = async (index: number) => {
    // Versetzt starten, damit nicht alle gleichzeitig reservieren
    await sleep(index * 1_500);
    let errors = 0;
    while (!options.shouldStop()) {
      const response = await fetch(options.endpoint, {
        method: "POST",
        headers: { authorization: `Bearer ${await getAdminIdToken()}`, "content-type": "application/json" },
        body: JSON.stringify({ ownerId: options.ownerId }),
      }).catch(() => null);
      const data = (await response?.json().catch(() => null)) as StepResponse | null;
      if (!data?.success) {
        errors += 1;
        options.onMessage(`Worker ${index + 1}: Fehler (${errors}/5): ${data?.error ?? response?.status ?? "Netzwerk"}`);
        if (errors >= 5) return;
        await sleep(3_000);
        continue;
      }
      errors = 0;
      if (data.message) options.onMessage(data.message);
      if (options.onTick && Date.now() - lastTick > 5_000) {
        lastTick = Date.now();
        options.onTick();
      }
      if (!data.pending) return;
      if (data.idle) await sleep(4_000);
    }
  };
  await Promise.all(Array.from({ length: options.workers }, (_, index) => worker(index)));
}
