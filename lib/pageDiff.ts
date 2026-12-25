/**
 * Lesbarer Vergleich zweier Seitenstände: Titel, Beschreibung, H1, Abschnitte und Wörter.
 * Reine Funktionen – für die Zusammenfassung je Version und die Vergleichsansicht.
 */

export type PageSection = { id: string; type: string; heading: string; lines: string[] };

export type PageOutline = {
  title: string;
  description: string;
  h1: string;
  images: string[];
  published: boolean | null;
  inheritsTemplate: boolean;
  sections: PageSection[];
  words: number;
};

export type SectionChange = {
  kind: "added" | "removed" | "changed" | "same";
  type: string;
  heading: string;
  removedLines: string[];
  addedLines: string[];
};

export type PageDiff = {
  fields: Array<{ label: string; before: string; after: string }>;
  sections: SectionChange[];
  added: number;
  removed: number;
  changed: number;
  wordsBefore: number;
  wordsAfter: number;
};

type Json = Record<string, unknown>;

const record = (value: unknown): Json => (value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : {});
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const str = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/** Technische Felder, die kein sichtbarer Text sind. */
const NON_TEXT_KEYS = new Set([
  "id", "type", "tone", "enabled", "variant", "layout", "align", "alignment", "icon", "iconName", "style", "color", "background",
  "image", "imageUrl", "src", "url", "href", "link", "buttonHref", "ctaHref", "secondaryHref", "columns", "imagePosition", "serviceKey", "locked", "blockId", "createdAt", "updatedAt",
]);
const IMAGE_KEYS = new Set(["image", "imageUrl", "src", "thumbnailUrl"]);

function collect(value: unknown, lines: string[], images: string[], key = "", depth = 0) {
  if (depth > 12) return;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return;
    if (IMAGE_KEYS.has(key)) images.push(trimmed);
    else if (!NON_TEXT_KEYS.has(key) && !/^(https?:\/\/|\/)\S*$/u.test(trimmed)) lines.push(...trimmed.split(/\n+/u).map((line) => line.trim()).filter(Boolean));
    return;
  }
  if (Array.isArray(value)) value.forEach((entry) => collect(entry, lines, images, key, depth + 1));
  else if (value && typeof value === "object") for (const [childKey, child] of Object.entries(value)) collect(child, lines, images, childKey, depth + 1);
}

function sectionsOf(data: Json, images: string[]): PageSection[] {
  const blocks = list(data.serviceBlocks).length ? list(data.serviceBlocks) : list(data.blocks);
  const fromBlocks = blocks.map((entry, index) => {
    const block = record(entry);
    const lines: string[] = [];
    collect(block, lines, images);
    const heading = str(block.heading) || str(block.title);
    return { id: str(block.id) || `${str(block.type)}-${index}`, type: str(block.type) || "abschnitt", heading, lines };
  });
  if (fromBlocks.length) return fromBlocks;
  // Ältere Ratgeber und Vorlagen ohne Pagebuilder: sections/faq
  return ["sections", "faq", "items"].flatMap((key) =>
    list(data[key]).map((entry, index) => {
      const item = record(entry);
      const lines: string[] = [];
      collect(item, lines, images);
      return { id: `${key}-${index}`, type: key === "faq" ? "faq" : "text", heading: str(item.heading) || str(item.title) || str(item.question), lines };
    }),
  );
}

const wordCount = (lines: string[]) => lines.join(" ").split(/\s+/u).filter(Boolean).length;

/** Titel, Beschreibung, H1 und Abschnitte eines gespeicherten Dokuments (alle Seitentypen). */
export function outlineOf(data: unknown): PageOutline {
  const page = record(data);
  const seo = record(page.seo);
  const images: string[] = [];
  const sections = sectionsOf(page, images);
  collect({ thumbnailUrl: page.thumbnailUrl, images: page.images, seoImage: { image: seo.image } }, [], images);
  const hero = [...list(page.serviceBlocks), ...list(page.blocks)].map(record).find((block) => block.type === "hero");
  const published = typeof page.published === "boolean" ? page.published : typeof page.visible === "boolean" ? page.visible : null;
  return {
    title: str(seo.title) || str(page.metaTitle) || str(page.titel) || str(page.title),
    description: str(seo.description) || str(page.metaDescription) || str(page.meta_description),
    h1: str(hero?.title) || str(page.titel) || str(page.title),
    images: [...new Set(images)],
    published,
    inheritsTemplate: page.inheritTemplate === true,
    sections,
    words: sections.reduce((sum, section) => sum + wordCount(section.lines), 0),
  };
}

const difference = (lines: string[], other: string[]) => {
  const remaining = [...other];
  return lines.filter((line) => {
    const index = remaining.indexOf(line);
    if (index < 0) return true;
    remaining.splice(index, 1);
    return false;
  });
};

/** Vergleich zweier Stände; `null` = Seite gab es nicht. */
export function diffPages(before: unknown, after: unknown): PageDiff {
  const left = outlineOf(before);
  const right = outlineOf(after);
  const publishedText = (value: boolean | null) => (value === null ? "" : value ? "sichtbar" : "ausgeblendet");
  const fields = [
    { label: "Titel bei Google", before: left.title, after: right.title },
    { label: "Beschreibung bei Google", before: left.description, after: right.description },
    { label: "Hauptüberschrift (H1)", before: left.h1, after: right.h1 },
    { label: "Sichtbarkeit", before: publishedText(left.published), after: publishedText(right.published) },
    { label: "Bilder", before: left.images.length ? `${left.images.length} Bild(er)` : "", after: right.images.length ? `${right.images.length} Bild(er)` : "" },
  ].filter((field) => field.before !== field.after);
  if (left.images.join("|") !== right.images.join("|") && !fields.some((field) => field.label === "Bilder")) {
    fields.push({ label: "Bilder", before: "andere Bildauswahl", after: "neue Bildauswahl" });
  }

  const previous = new Map(left.sections.map((section) => [section.id, section]));
  const sections: SectionChange[] = right.sections.map((section) => {
    const old = previous.get(section.id);
    previous.delete(section.id);
    if (!old) return { kind: "added", type: section.type, heading: section.heading, removedLines: [], addedLines: section.lines };
    const removedLines = difference(old.lines, section.lines);
    const addedLines = difference(section.lines, old.lines);
    return { kind: removedLines.length || addedLines.length ? "changed" : "same", type: section.type, heading: section.heading || old.heading, removedLines, addedLines };
  });
  for (const section of previous.values()) sections.push({ kind: "removed", type: section.type, heading: section.heading, removedLines: section.lines, addedLines: [] });
  const count = (kind: SectionChange["kind"]) => sections.filter((section) => section.kind === kind).length;
  return { fields, sections, added: count("added"), removed: count("removed"), changed: count("changed"), wordsBefore: left.words, wordsAfter: right.words };
}

export type ChangeSummary = {
  title?: { before: string; after: string };
  description?: { before: string; after: string };
  h1?: { before: string; after: string };
  blocksAdded: number;
  blocksRemoved: number;
  blocksChanged: number;
  wordsBefore: number;
  wordsAfter: number;
  text: string;
};

/** Kurze Zusammenfassung des Unterschieds (wird mit der Version gespeichert). */
export function summarizeChange(before: unknown, after: unknown): ChangeSummary {
  const diff = diffPages(before, after);
  const field = (label: string) => {
    const match = diff.fields.find((entry) => entry.label === label);
    return match ? { before: match.before, after: match.after } : undefined;
  };
  const parts = [
    !before ? "Seite neu angelegt" : !after ? "Seite gelöscht" : "",
    ...diff.fields.map((entry) => `${entry.label} geändert`),
    diff.added ? `${diff.added} Abschnitt(e) neu` : "",
    diff.removed ? `${diff.removed} entfernt` : "",
    diff.changed ? `${diff.changed} überarbeitet` : "",
    diff.wordsBefore !== diff.wordsAfter ? `Wörter ${diff.wordsBefore} → ${diff.wordsAfter}` : "",
  ].filter(Boolean);
  const title = field("Titel bei Google");
  const description = field("Beschreibung bei Google");
  const h1 = field("Hauptüberschrift (H1)");
  return {
    ...(title ? { title } : {}),
    ...(description ? { description } : {}),
    ...(h1 ? { h1 } : {}),
    blocksAdded: diff.added,
    blocksRemoved: diff.removed,
    blocksChanged: diff.changed,
    wordsBefore: diff.wordsBefore,
    wordsAfter: diff.wordsAfter,
    text: parts.join(", ") || "Nur technische Felder geändert",
  };
}
