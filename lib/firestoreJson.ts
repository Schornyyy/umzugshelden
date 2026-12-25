import { DocumentReference, FieldValue, GeoPoint, Timestamp, type Firestore } from "firebase-admin/firestore";

/**
 * Firestore-Daten als JSON und zurück – gemeinsam genutzt von den MCP-Werkzeugen und vom
 * Versionsarchiv. Zeitstempel erscheinen als {"$timestamp": ISO}, damit sie erhalten bleiben.
 */

export function toJson(value: unknown, depth = 0): unknown {
  if (depth > 20) return "[zu tief verschachtelt]";
  if (value instanceof Timestamp) return { $timestamp: value.toDate().toISOString() };
  if (value instanceof GeoPoint) return { $geopoint: [value.latitude, value.longitude] };
  if (value instanceof DocumentReference) return { $ref: value.path };
  if (Array.isArray(value)) return value.map((entry) => toJson(entry, depth + 1));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, toJson(entry, depth + 1)]));
  }
  return value;
}

/** JSON → Firestore: {"$timestamp": ISO}, {"$serverTimestamp": true}, {"$delete": true}, {"$geopoint": [lat, lng]}, {"$ref": Pfad}. */
export function fromJson(value: unknown, database?: Firestore, depth = 0): unknown {
  if (depth > 20) throw new Error("Daten zu tief verschachtelt");
  if (Array.isArray(value)) return value.map((entry) => fromJson(entry, database, depth + 1));
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (typeof record.$timestamp === "string") {
      const time = Date.parse(record.$timestamp);
      if (Number.isNaN(time)) throw new Error(`Ungültiges Datum: ${record.$timestamp}`);
      return Timestamp.fromMillis(time);
    }
    if (record.$serverTimestamp === true) return FieldValue.serverTimestamp();
    if (record.$delete === true) return FieldValue.delete();
    if (Array.isArray(record.$geopoint)) return new GeoPoint(Number(record.$geopoint[0]), Number(record.$geopoint[1]));
    if (typeof record.$ref === "string" && database) return database.doc(record.$ref);
    return Object.fromEntries(Object.entries(record).map(([key, entry]) => [key, fromJson(entry, database, depth + 1)]));
  }
  return value;
}
