import "server-only";

import { createHash } from "node:crypto";
import { FieldValue, Timestamp, type DocumentData, type DocumentReference, type Transaction, type WriteBatch } from "firebase-admin/firestore";
import { CITY_SERVICE_PAGE_COLLECTION, CITY_LANDING_PAGE_COLLECTION, cityServicePath } from "@/lib/cityPageIds";
import { collectionOf, contentPathOf, isContentPath, isTemplatePath } from "@/lib/contentPages";
import { getAdminDatabase } from "@/lib/firebaseAdmin";
import { fromJson, toJson } from "@/lib/firestoreJson";
import { summarizeChange } from "@/lib/pageDiff";
import { revalidateContent } from "@/lib/revalidateContent";
import { cities } from "@/statics/Lists";
import type { CityServiceKey } from "@/types/city/CityServicePage";
import type { ChangeContext, PageVersionMeta, SeoEvent } from "@/types/seo/SeoHistory";
import { slugify } from "@/utils/slugify";

/**
 * Der einzige Schreibweg für Seiteninhalte: Jede Änderung an Stadtseiten, Landingpages, Projekten,
 * Ratgebern und Vorlagen legt in derselben Transaktion den alten Stand als Version und ein Ereignis ab.
 * `lib/pageWriteGuard.test.ts` schlägt fehl, wenn irgendwo anders direkt geschrieben wird.
 */

export const VERSION_COLLECTION = "seoVersions_umzugshelden";
export const EVENT_COLLECTION = "seoEvents_umzugshelden";

/** Firestore-Grenze 1 MB je Dokument – alter und neuer Stand zusammen bleiben darunter. */
const MAX_STATE_BYTES = 900_000;
/** Ein Schreibvorgang sind bis zu drei Operationen (Seite, Version, Ereignis); Batches fassen 500. */
const WRITES_PER_BATCH = 100;

export type PageWrite =
  | { kind: "set"; reference: DocumentReference; data: DocumentData; merge?: boolean }
  | { kind: "create"; reference: DocumentReference; data: DocumentData }
  | { kind: "update"; reference: DocumentReference; data: DocumentData }
  | { kind: "delete"; reference: DocumentReference };

function ownerIdOfSite() {
  const ownerId = process.env.NEXT_PUBLIC_OWNERID?.trim();
  if (!ownerId) throw new Error("NEXT_PUBLIC_OWNERID ist nicht konfiguriert.");
  return ownerId;
}

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype;

/** FieldValue-Platzhalter für die Vorschau des neuen Stands auflösen. */
function resolveValue(value: unknown, previous: unknown): unknown {
  if (value instanceof FieldValue) {
    const name = value.constructor.name;
    if (name === "DeleteTransform") return undefined;
    if (name === "ServerTimestampTransform") return Timestamp.now();
    return previous;
  }
  return value;
}

function mergeDeep(target: Record<string, unknown>, patch: Record<string, unknown>) {
  for (const [key, value] of Object.entries(patch)) {
    if (value instanceof FieldValue) {
      const resolved = resolveValue(value, target[key]);
      if (resolved === undefined) delete target[key];
      else target[key] = resolved;
    } else if (isPlainObject(value) && isPlainObject(target[key])) {
      target[key] = mergeDeep({ ...(target[key] as Record<string, unknown>) }, value);
    } else if (value !== undefined) target[key] = value;
  }
  return target;
}

/** Stand nach dem Schreiben – so, wie Firestore ihn speichern wird (`update`: Punkt-Pfade). */
export function applyWrite(before: DocumentData | null, write: PageWrite): DocumentData | null {
  if (write.kind === "delete") return null;
  if (write.kind === "create" || (write.kind === "set" && !write.merge)) return mergeDeep({}, write.data);
  if (write.kind === "set") return mergeDeep({ ...(before ?? {}) }, write.data);
  const next: Record<string, unknown> = { ...(before ?? {}) };
  for (const [key, value] of Object.entries(write.data)) {
    const parts = key.split(".");
    let node = next;
    for (const part of parts.slice(0, -1)) {
      node[part] = { ...((node[part] as Record<string, unknown>) ?? {}) };
      node = node[part] as Record<string, unknown>;
    }
    const leaf = parts.at(-1)!;
    const resolved = resolveValue(value, node[leaf]);
    if (resolved === undefined) delete node[leaf];
    else node[leaf] = resolved;
  }
  return next;
}

/** Felder, deren Änderung allein keine neue Version braucht. */
const BOOKKEEPING = new Set(["updatedAt", "createdAt", "localizedAt", "linksCleanedAt", "lastOptimizedAt", "migratedAt"]);
const sortKeys = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(sortKeys)
    : value && typeof value === "object"
      ? Object.fromEntries(Object.entries(value).sort(([left], [right]) => (left < right ? -1 : 1)).map(([key, entry]) => [key, sortKeys(entry)]))
      : value;
const comparable = (data: DocumentData | null) =>
  data ? JSON.stringify(sortKeys(toJson(Object.fromEntries(Object.entries(data).filter(([key]) => !BOOKKEEPING.has(key)))))) : "";

const serializeState = (data: DocumentData | null) => (data ? JSON.stringify(toJson(data)) : null);

/** Seiten, die eine Vorlage erben (dort wirkt die Vorlagenänderung). */
async function pagesInheriting(ownerId: string, documentPath: string, data: DocumentData | null) {
  const database = getAdminDatabase();
  const slugs = cities.map((city) => slugify(city));
  if (collectionOf(documentPath) === "cityServiceTemplates") {
    const serviceKey = (data?.serviceKey ?? documentPath.split("__").at(-1)) as CityServiceKey;
    const snapshot = await database.collection(CITY_SERVICE_PAGE_COLLECTION).where("ownerId", "==", ownerId).select("citySlug", "serviceKey", "inheritTemplate").get();
    const own = new Set(snapshot.docs.filter((page) => page.get("serviceKey") === serviceKey && page.get("inheritTemplate") === false).map((page) => String(page.get("citySlug"))));
    return slugs.filter((slug) => !own.has(slug)).map((slug) => cityServicePath(slug, serviceKey));
  }
  const snapshot = await database.collection(CITY_LANDING_PAGE_COLLECTION).where("ownerId", "==", ownerId).select("citySlug", "inheritTemplate").get();
  const own = new Set(snapshot.docs.filter((page) => page.get("inheritTemplate") === false).map((page) => String(page.get("citySlug"))));
  return slugs.filter((slug) => !own.has(slug)).map((slug) => cityServicePath(slug));
}

type Writer = Transaction | WriteBatch;

/** Seite schreiben, Version und Ereignis im selben Batch bzw. in derselben Transaktion vormerken. */
function stage(writer: Writer, write: PageWrite, before: DocumentData | null, context: ChangeContext, inheriting: string[] | null) {
  const database = getAdminDatabase();
  const target = writer as WriteBatch;
  const next = applyWrite(before, write);

  if (write.kind === "set") target.set(write.reference, write.data, { merge: write.merge === true });
  else if (write.kind === "create") target.create(write.reference, write.data);
  else if (write.kind === "update") target.update(write.reference, write.data);
  else target.delete(write.reference);

  // Nichts Sichtbares geändert (z. B. nur Zeitstempel): keine Version
  if (comparable(before) === comparable(next)) return null;

  const ownerId = String(before?.ownerId || next?.ownerId || "") || ownerIdOfSite();
  const documentPath = write.reference.path;
  const path = contentPathOf(documentPath, next ?? before);
  const summary = summarizeChange(before, next);
  // Stadtseiten ohne eigenes Dokument zeigen die Vorlage – das ist keine neue Seite
  if (!before && /^city(Service|Landing)Pages\//u.test(documentPath)) summary.text = summary.text.replace("Seite neu angelegt", "Eigene Fassung angelegt (vorher die Vorlage)");
  const at = Date.now();
  const versionReference = database.collection(VERSION_COLLECTION).doc();
  const beforeState = serializeState(before);
  let afterState = serializeState(next);
  if (Buffer.byteLength(beforeState ?? "") + Buffer.byteLength(afterState ?? "") > MAX_STATE_BYTES) afterState = null;
  const version: PageVersionMeta = {
    id: versionReference.id,
    ownerId,
    path,
    documentPath,
    at,
    trigger: context.trigger,
    actor: context.actor.slice(0, 200),
    reason: context.reason.slice(0, 500),
    existed: before !== null,
    summary,
    restorable: true,
  };
  target.set(versionReference, { ...JSON.parse(JSON.stringify(version)), before: beforeState, after: afterState });

  const template = isTemplatePath(documentPath);
  const event: SeoEvent = {
    id: versionReference.id,
    ownerId,
    paths: template ? [path, ...(inheriting ?? [])] : [path],
    at,
    type: template ? "vorlage" : "aenderung",
    title: template ? "Vorlage geändert" : "Eigene Änderung",
    detail: `${context.reason || "Ohne Begründung"} (${summary.text})`.slice(0, 600),
    source: context.actor.slice(0, 200),
    trigger: context.trigger,
    versionId: versionReference.id,
  };
  target.set(database.collection(EVENT_COLLECTION).doc(versionReference.id), JSON.parse(JSON.stringify(event)));
  return version;
}

function assertContent(write: PageWrite) {
  if (!isContentPath(write.reference.path)) throw new Error(`Kein Seiteninhalt: ${write.reference.path}`);
}

/**
 * Für eigene Transaktionen: `before` muss in derselben Transaktion gelesen worden sein.
 * `inheriting` nur bei Vorlagen (siehe `templatePages`).
 */
export function stagePageWrite(transaction: Transaction, write: PageWrite, before: DocumentData | null, context: ChangeContext, inheriting: string[] | null = null) {
  assertContent(write);
  return stage(transaction, write, before, context, inheriting);
}

export function templatePages(ownerId: string, documentPath: string, data: DocumentData | null) {
  return pagesInheriting(ownerId, documentPath, data);
}

async function inheritingFor(write: PageWrite, before: DocumentData | null) {
  if (!isTemplatePath(write.reference.path)) return null;
  const data = write.kind === "delete" ? before : write.data;
  return pagesInheriting(String(before?.ownerId || data?.ownerId || "") || ownerIdOfSite(), write.reference.path, data ?? before);
}

/** Eine Seite versioniert schreiben. Liefert die Version (null, wenn sich inhaltlich nichts geändert hat). */
export async function writePage(write: PageWrite, context: ChangeContext) {
  assertContent(write);
  const inheriting = await inheritingFor(write, null);
  return getAdminDatabase().runTransaction(async (transaction) => {
    const snapshot = await transaction.get(write.reference);
    const before = snapshot.data() ?? null;
    if (write.kind === "delete" && !before) return null;
    if (write.kind === "update" && !before) throw new Error(`Dokument existiert nicht: ${write.reference.path}`);
    return stage(transaction, write, before, context, inheriting);
  });
}

/** Viele Seiten in Batches versioniert schreiben (Kampagnen, Migration, Link-Bereinigung). */
export async function writePages(writes: PageWrite[], context: ChangeContext) {
  writes.forEach(assertContent);
  const database = getAdminDatabase();
  let versions = 0;
  for (let offset = 0; offset < writes.length; offset += WRITES_PER_BATCH) {
    const chunk = writes.slice(offset, offset + WRITES_PER_BATCH);
    const snapshots = await database.getAll(...chunk.map((write) => write.reference));
    const inheriting = await Promise.all(chunk.map((write, index) => inheritingFor(write, snapshots[index].data() ?? null)));
    const batch = database.batch();
    chunk.forEach((write, index) => {
      const before = snapshots[index].data() ?? null;
      if (write.kind === "delete" && !before) return;
      if (stage(batch, write, before, context, inheriting[index])) versions += 1;
    });
    await batch.commit();
  }
  return versions;
}

/**
 * Eintrag aus den alten Protokollen übernehmen (stabile ID, mehrfaches Ausführen ist harmlos).
 * `next` ist der bekannte Stand nach der Änderung – nur für die Zusammenfassung, gespeichert wird
 * er nur, wenn er sicher ist (`keepNext`).
 */
export function historicVersion(input: {
  id: string;
  ownerId: string;
  documentPath: string;
  at: number;
  context: ChangeContext;
  existed: boolean;
  before: DocumentData | null;
  next: DocumentData | null;
  keepNext: boolean;
  legacy: string;
  inheriting?: string[] | null;
}) {
  const path = contentPathOf(input.documentPath, input.before ?? input.next);
  const summary = summarizeChange(input.before, input.next);
  const beforeState = serializeState(input.before);
  let afterState = input.keepNext ? serializeState(input.next) : null;
  if (Buffer.byteLength(beforeState ?? "") + Buffer.byteLength(afterState ?? "") > MAX_STATE_BYTES) afterState = null;
  const version: PageVersionMeta = {
    id: input.id,
    ownerId: input.ownerId,
    path,
    documentPath: input.documentPath,
    at: input.at,
    trigger: input.context.trigger,
    actor: input.context.actor,
    reason: input.context.reason,
    existed: input.existed,
    summary,
    restorable: !input.existed || Boolean(beforeState && Buffer.byteLength(beforeState) <= MAX_STATE_BYTES),
    legacy: input.legacy,
  };
  const template = isTemplatePath(input.documentPath);
  const event: SeoEvent = {
    id: input.id,
    ownerId: input.ownerId,
    paths: template ? [path, ...(input.inheriting ?? [])] : [path],
    at: input.at,
    type: template ? "vorlage" : "aenderung",
    title: template ? "Vorlage geändert" : "Eigene Änderung",
    detail: `${input.context.reason} (${summary.text})`.slice(0, 600),
    source: input.context.actor,
    trigger: input.context.trigger,
    versionId: input.id,
  };
  const size = Buffer.byteLength(beforeState ?? "") + Buffer.byteLength(afterState ?? "");
  return {
    version: { ...version, before: version.restorable ? beforeState : null, after: afterState },
    event,
    size,
  };
}

export async function saveHistoricVersions(entries: Array<ReturnType<typeof historicVersion>>) {
  const database = getAdminDatabase();
  // Firestore-Anfragen sind auf 10 MB begrenzt: nach Größe und Anzahl aufteilen
  for (let offset = 0; offset < entries.length; ) {
    const batch = database.batch();
    let bytes = 0;
    let count = 0;
    while (offset < entries.length && count < 100 && (count === 0 || bytes + entries[offset].size < 5_000_000)) {
      const entry = entries[offset];
      batch.set(database.collection(VERSION_COLLECTION).doc(entry.version.id), JSON.parse(JSON.stringify(entry.version)));
      batch.set(database.collection(EVENT_COLLECTION).doc(entry.event.id), JSON.parse(JSON.stringify(entry.event)));
      bytes += entry.size;
      count += 1;
      offset += 1;
    }
    await batch.commit();
  }
}

/* ------------------------------------------------------------------ */
/* Lesen und Wiederherstellen                                            */
/* ------------------------------------------------------------------ */

const toMeta = (data: DocumentData): PageVersionMeta => {
  const meta = { ...data };
  delete meta.before;
  delete meta.after;
  return meta as PageVersionMeta;
};

export async function getVersion(ownerId: string, versionId: string) {
  const snapshot = await getAdminDatabase().collection(VERSION_COLLECTION).doc(versionId || "-").get();
  if (!snapshot.exists || snapshot.get("ownerId") !== ownerId) throw new Error("Version nicht gefunden.");
  const data = snapshot.data()!;
  const state = (value: unknown) => (typeof value === "string" ? (JSON.parse(value) as Record<string, unknown>) : null);
  return { meta: toMeta(data), before: state(data.before), after: state(data.after), hasAfter: typeof data.after === "string" };
}

/** Versionen eines Dokuments, neueste zuerst (ohne die großen Stände). */
export async function listVersions(ownerId: string, documentPath: string, limit = 100): Promise<PageVersionMeta[]> {
  const snapshot = await getAdminDatabase()
    .collection(VERSION_COLLECTION)
    .where("documentPath", "==", documentPath)
    .select("id", "ownerId", "path", "documentPath", "at", "trigger", "actor", "reason", "existed", "summary", "restorable", "legacy")
    .get();
  return snapshot.docs
    .map((document) => document.data() as PageVersionMeta)
    .filter((version) => version.ownerId === ownerId)
    .sort((left, right) => right.at - left.at)
    .slice(0, limit);
}

/**
 * Stellt den Stand vor (bzw. nach) einer Version wieder her. Das ist selbst eine Änderung mit
 * eigener Version; die Seite wird neu erzeugt.
 */
export async function restoreVersion(ownerId: string, versionId: string, state: "before" | "after", actor: string) {
  const version = await getVersion(ownerId, versionId);
  if (!isContentPath(version.meta.documentPath)) throw new Error("Diese Version lässt sich nicht wiederherstellen.");
  if (state === "after" && !version.hasAfter) throw new Error("Der Stand nach dieser Änderung ist nicht gespeichert.");
  const json = state === "before" ? version.before : version.after;
  if (state === "before" && version.meta.existed && !json) throw new Error("Für diese Version ist kein alter Stand gespeichert.");
  const database = getAdminDatabase();
  const reference = database.doc(version.meta.documentPath);
  const context: ChangeContext = {
    trigger: "zuruecksetzen",
    actor,
    reason: `Stand ${state === "before" ? "vor" : "nach"} der Änderung vom ${new Date(version.meta.at).toLocaleString("de-DE", { timeZone: "Europe/Berlin" })} wiederhergestellt`,
  };
  const restored = await writePage(
    json
      ? { kind: "set", reference, data: { ...(fromJson(json, database) as DocumentData), updatedAt: Date.now() } }
      : { kind: "delete", reference },
    context,
  );
  const current = (await reference.get()).data() ?? null;
  revalidateContent(version.meta.path, version.meta.documentPath, current ?? (version.before as DocumentData | null));
  return { path: version.meta.path, documentPath: version.meta.documentPath, version: restored, data: current ?? json };
}

/** Stabile ID für Ereignisse aus Hintergrundläufen (mehrfaches Ausführen legt nichts doppelt an). */
export function eventId(...parts: Array<string | number>) {
  return createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 28);
}
