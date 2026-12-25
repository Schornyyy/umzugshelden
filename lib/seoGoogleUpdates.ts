import "server-only";

import { z } from "zod";
import { addEvents, type NewEvent } from "@/lib/seoEvents";

/** Google-Updates und Störungen der Suche aus dem öffentlichen Google Search Status Dashboard. */

const SOURCE_URL = "https://status.search.google.com/incidents.json";
const MAX_AGE_MS = 500 * 86_400_000;

const incidentSchema = z.object({
  id: z.string(),
  begin: z.string(),
  end: z.string().nullish(),
  external_desc: z.string(),
  service_name: z.string().nullish(),
});

export async function syncGoogleUpdates(ownerId: string, now = Date.now()) {
  const response = await fetch(SOURCE_URL, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`Google Search Status antwortete mit HTTP ${response.status}.`);
  const incidents = z.array(incidentSchema).parse(await response.json());
  const events: NewEvent[] = incidents
    .map((incident) => ({ ...incident, start: Date.parse(incident.begin), stop: incident.end ? Date.parse(incident.end) : null }))
    // Nur was die Suchergebnisse betrifft (Ranking, Indexierung, Crawling)
    .filter((incident) => Number.isFinite(incident.start) && now - incident.start < MAX_AGE_MS && /ranking|indexing|crawling|serving/iu.test(incident.service_name ?? "Ranking"))
    .map((incident) => ({
      key: [incident.id],
      paths: ["*"],
      at: incident.start,
      // Ohne Ende läuft das Update noch
      endAt: incident.stop ?? now,
      type: "google-update" as const,
      title: incident.external_desc.slice(0, 120),
      detail: `Google-Meldung (${incident.service_name ?? "Suche"})${incident.stop ? "" : " – läuft noch"}.`,
      source: "Google Search Status",
    }));
  return addEvents(ownerId, events);
}

/** Von Hand im Admin eingetragenes Update (falls die Quelle etwas nicht enthält). */
export async function addManualGoogleUpdate(ownerId: string, input: { title: string; from: string; to: string }) {
  const at = Date.parse(`${input.from}T00:00:00Z`);
  const endAt = Date.parse(`${input.to}T23:59:59Z`);
  if (!Number.isFinite(at) || !Number.isFinite(endAt) || endAt < at) throw new Error("Bitte ein gültiges Von- und Bis-Datum angeben.");
  await addEvents(ownerId, [{ key: ["manuell", input.title, input.from], paths: ["*"], at, endAt, type: "google-update", title: input.title, detail: "Von Hand eingetragen.", source: "Admin" }]);
}
