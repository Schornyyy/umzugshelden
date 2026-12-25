import type { CityServiceBlock, CityServiceBlockType } from "@/types/city/CityServicePage";

/**
 * Wendet KI-Änderungen auf Pagebuilder-Blöcke an – strikt typsicher:
 * Die KI darf nur vorhandene Textfelder ändern (gleiche Form wie im Original),
 * Bilder, Links, Layout und Stil bleiben erhalten. Das Ergebnis ist immer
 * wieder ein gültiges Pagebuilder-Dokument.
 */

export type BlockUpdate = { blockId: string; fields: Record<string, unknown>; reason: string };
export type BlockRemoval = { blockId: string; reason: string };
export type BlockAddition<S> = { afterBlockId: string | null; section: S; reason: string };
export type BlockChange = { op: "update" | "add" | "remove"; blockId: string; type: string; heading: string; reason: string };

/** Diese Blöcke dürfen entfernt werden (reine Inhaltsblöcke). */
export const REMOVABLE_BLOCK_TYPES: ReadonlySet<CityServiceBlockType> = new Set([
  "intro",
  "imageText",
  "cardGrid",
  "checkList",
  "process",
  "accordion",
  "stats",
  "spacer",
]);

/** Kontakt und automatisch befüllte Blöcke: Inhalte nie durch die KI ändern. */
export const LOCKED_BLOCK_TYPES: ReadonlySet<CityServiceBlockType> = new Set([
  "contact",
  "nearbyCities",
  "otherServices",
  "serviceCards",
  "localArea",
  "testimonials",
  "logoCloud",
  "team",
]);

/**
 * Überprüfbare Fakten, die eine KI leicht erfindet: Kontaktdaten, Öffnungs- und
 * Reaktionszeiten, Preise, Prozente, Erfahrungsjahre, Garantien, Bewertungszahlen.
 * Sätze damit werden aus KI-Texten entfernt – unabhängig vom Prompt.
 */
const UNVERIFIABLE_CLAIMS = [
  /[\w.+-]+@[\w-]+\.[\w.]+/u,
  /https?:\/\/|www\./iu,
  /(?:\+49|\b0)\s?\d{2,5}[\s/-]?\d{3,}/u,
  /\b\d{1,2}[:.]\d{2}\s?Uhr|\bMontag bis|\bMo\.?\s?[-–]\s?(?:Fr|Sa)\b|Öffnungszeit/iu,
  /\d+(?:[.,]\d+)?\s?(?:€|Euro\b|EUR\b)/iu,
  /\d+(?:[.,]\d+)?\s?(?:%|Prozent)/iu,
  /\b\d+\s?(?:Jahre|Jahren|Jahrzehnte)\b|\bseit\s(?:19|20)\d{2}\b/iu,
  /innerhalb\s(?:von\s)?\d+\s?(?:Minuten|Stunden|Tagen|Werktagen)/iu,
  /garantier|Garantie|zertifiziert|TÜV|Testsieger/iu,
  /\d[.,]\d\s?(?:Sterne|★)|\b\d+\s(?:Bewertungen|Rezensionen|zufriedene)/iu,
];

/** Belegte Zusage der Umzugshelden (FIXED_PRICE_GUARANTEE) – gilt nicht als erfundene Garantie. */
const APPROVED_CLAIMS = [/Festpreis[-\s]?garantie/giu, /garantierte[nmrs]?\s+Festpreis/giu];

export function hasUnverifiableClaim(text: string) {
  const rest = APPROVED_CLAIMS.reduce((value, pattern) => value.replace(pattern, ""), text);
  return UNVERIFIABLE_CLAIMS.some((pattern) => pattern.test(rest));
}

/** Entfernt Sätze mit unbelegbaren Fakten; liefert null, wenn nichts übrig bleibt. */
export function scrubClaims(text: string): string | null {
  const sentences = text.split(/(?<=[.!?])\s+/u);
  const kept = sentences.filter((sentence) => !hasUnverifiableClaim(sentence));
  const result = kept.join(" ").trim();
  return result.length >= 3 ? result : null;
}

/** Wendet scrubClaims rekursiv auf alle Strings an (leere Strings bleiben leer). */
export function scrubDeep<T>(value: T): T {
  if (typeof value === "string") return (value.trim() ? scrubClaims(value) ?? "" : value) as T;
  if (Array.isArray(value)) return value.map((entry) => scrubDeep(entry)) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, scrubDeep(entry)])) as T;
  }
  return value;
}

/** Neue Abschnitte landen ohne Positionsangabe vor diesen Blöcken. */
const INSERT_BEFORE: ReadonlySet<string> = new Set(["faq", "contact", "nearbyCities", "otherServices"]);
const MAX_TEXT = 6_000;
const STRUCTURE_KEYS = new Set(["id", "type", "enabled", "tone", "style", "headingLevel"]);

/** Felder, die Medien, Links oder Layout steuern – nie durch die KI änderbar. */
export function isTextField(key: string) {
  if (STRUCTURE_KEYS.has(key)) return false;
  if (/^(image|src|poster|avatar|logo)$/iu.test(key)) return false;
  if (/(Url|Image|Color|Position)$/u.test(key)) return false;
  return true;
}

const cleanString = (value: unknown) => (typeof value === "string" && value.trim() ? scrubClaims(value.trim().slice(0, MAX_TEXT)) : null);

/** Neue Liste mit derselben Elementform wie das Original (Medienfelder werden übernommen). */
function mergeArray(original: unknown[], next: unknown[]): unknown[] | null {
  if (!original.length || !Array.isArray(next) || !next.length) return null;
  const template = original[0];
  if (typeof template === "string") {
    const strings = next.map(cleanString).filter((value): value is string => value !== null);
    return strings.length >= Math.min(2, original.length) ? strings.slice(0, 15) : null;
  }
  if (!template || typeof template !== "object") return null;
  const merged = next.flatMap((entry, index) => {
    if (!entry || typeof entry !== "object") return [];
    const source = original[index % original.length] as Record<string, unknown>;
    const element: Record<string, unknown> = { ...source };
    for (const [key, value] of Object.entries(template as Record<string, unknown>)) {
      if (typeof value !== "string" || !isTextField(key)) continue;
      const text = cleanString((entry as Record<string, unknown>)[key]);
      // Pflicht-Textfelder (im Original befüllt) müssen auch neu befüllt sein
      if (text === null && value.trim()) return [];
      if (text !== null) element[key] = text;
    }
    return [element];
  });
  return merged.length >= Math.min(2, original.length) ? merged.slice(0, 15) : null;
}

/** Übernimmt nur Textfelder, die es im Block gibt und deren Form passt. */
export function mergeBlockFields(block: CityServiceBlock, fields: Record<string, unknown>): { block: CityServiceBlock; changed: boolean } {
  if (LOCKED_BLOCK_TYPES.has(block.type)) return { block, changed: false };
  const original = block as unknown as Record<string, unknown>;
  const next: Record<string, unknown> = { ...original };
  let changed = false;
  for (const [key, value] of Object.entries(fields)) {
    if (!isTextField(key) || !(key in original)) continue;
    const current = original[key];
    if (typeof current === "string") {
      const text = cleanString(value);
      if (text !== null && text !== current) {
        next[key] = text;
        changed = true;
      }
    } else if (Array.isArray(current) && Array.isArray(value)) {
      const merged = mergeArray(current, value);
      if (merged && JSON.stringify(merged) !== JSON.stringify(current)) {
        next[key] = merged;
        changed = true;
      }
    }
  }
  return { block: next as unknown as CityServiceBlock, changed };
}

export function blockHeading(block: CityServiceBlock) {
  const record = block as unknown as Record<string, unknown>;
  return String(record.heading ?? record.title ?? block.type);
}

/** Text-Inhalt eines Blocks für den KI-Prompt (ohne Bilder, Links und Stil). */
export function editableContent(block: CityServiceBlock) {
  const content: Record<string, unknown> = { id: block.id, type: block.type, enabled: block.enabled };
  // Gesperrte Blöcke nur mit Typ und Überschrift zeigen – sie werden nicht geändert
  if (LOCKED_BLOCK_TYPES.has(block.type)) return { ...content, locked: true, heading: blockHeading(block) };
  for (const [key, value] of Object.entries(block as unknown as Record<string, unknown>)) {
    if (!isTextField(key)) continue;
    if (typeof value === "string") content[key] = value;
    else if (Array.isArray(value) && value.length) {
      content[key] = value.map((entry) =>
        entry && typeof entry === "object"
          ? Object.fromEntries(Object.entries(entry).filter(([field, text]) => typeof text === "string" && isTextField(field)))
          : entry,
      );
    }
  }
  return content;
}

export function applyBlockOperations<S>(
  blocks: readonly CityServiceBlock[],
  operations: { updates: BlockUpdate[]; removals: BlockRemoval[]; additions: BlockAddition<S>[] },
  createBlocks: (section: S, index: number) => CityServiceBlock[],
  options: { maxRemovalShare?: number } = {},
): { blocks: CityServiceBlock[]; changes: BlockChange[] } {
  const changes: BlockChange[] = [];
  let next = blocks.map((block) => {
    const update = operations.updates.find((entry) => entry.blockId === block.id);
    if (!update) return block;
    const merged = mergeBlockFields(block, update.fields);
    if (merged.changed) changes.push({ op: "update", blockId: block.id, type: block.type, heading: blockHeading(merged.block), reason: update.reason });
    return merged.block;
  });

  const maxRemovals = Math.floor(blocks.length * (options.maxRemovalShare ?? 0.4));
  const removable = operations.removals
    .filter((removal) => next.some((block) => block.id === removal.blockId && REMOVABLE_BLOCK_TYPES.has(block.type)))
    .slice(0, maxRemovals);
  removable.forEach((removal) => {
    const block = next.find((entry) => entry.id === removal.blockId)!;
    changes.push({ op: "remove", blockId: block.id, type: block.type, heading: blockHeading(block), reason: removal.reason });
  });
  const removedIds = new Set(removable.map((removal) => removal.blockId));
  next = next.filter((block) => !removedIds.has(block.id));

  operations.additions.forEach((addition, index) => {
    const created = createBlocks(scrubDeep(addition.section), index);
    if (!created.length) return;
    const anchor = addition.afterBlockId ? next.findIndex((block) => block.id === addition.afterBlockId) : -1;
    const fallback = next.findIndex((block) => INSERT_BEFORE.has(block.type));
    const position = anchor >= 0 ? anchor + 1 : fallback >= 0 ? fallback : next.length;
    next = [...next.slice(0, position), ...created, ...next.slice(position)];
    created.forEach((block) => changes.push({ op: "add", blockId: block.id, type: block.type, heading: blockHeading(block), reason: addition.reason }));
  });

  return { blocks: next, changes };
}
