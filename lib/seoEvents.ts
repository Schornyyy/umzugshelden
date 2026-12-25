import "server-only";

import { getAdminDatabase } from "@/lib/firebaseAdmin";
import { EVENT_COLLECTION, eventId } from "@/lib/pageVersions";
import type { SeoEvent } from "@/types/seo/SeoHistory";

/** Zeitleiste je Seite und für die ganze Website (`paths` enthält `*`). */

export type NewEvent = Omit<SeoEvent, "id" | "ownerId"> & { key: Array<string | number> };

const clean = <T,>(value: T) => JSON.parse(JSON.stringify(value)) as T;

/** Ereignisse mit stabiler ID speichern – wiederholte Läufe legen nichts doppelt an. */
export async function addEvents(ownerId: string, events: NewEvent[]) {
  const database = getAdminDatabase();
  for (let offset = 0; offset < events.length; offset += 400) {
    const batch = database.batch();
    for (const { key, ...event } of events.slice(offset, offset + 400)) {
      const id = eventId(ownerId, event.type, ...key);
      batch.set(database.collection(EVENT_COLLECTION).doc(id), clean({ ...event, id, ownerId } satisfies SeoEvent));
    }
    await batch.commit();
  }
  return events.length;
}

const newestFirst = (events: SeoEvent[]) => events.sort((left, right) => right.at - left.at);

/** Ereignisse einer Seite inklusive Vorlagen- und Website-Ereignissen. */
export async function listPageEvents(ownerId: string, path: string, since = 0, limit = 300) {
  const snapshot = await getAdminDatabase().collection(EVENT_COLLECTION).where("paths", "array-contains-any", [path, "*"]).get();
  return newestFirst(
    snapshot.docs.map((document) => document.data() as SeoEvent).filter((event) => event.ownerId === ownerId && (event.endAt ?? event.at) >= since),
  ).slice(0, limit);
}

/** Alle Ereignisse seit einem Zeitpunkt (Übersicht und Ursachenberechnung). */
export async function listRecentEvents(ownerId: string, since: number) {
  const snapshot = await getAdminDatabase().collection(EVENT_COLLECTION).where("at", ">=", since).get();
  return newestFirst(snapshot.docs.map((document) => document.data() as SeoEvent).filter((event) => event.ownerId === ownerId));
}
