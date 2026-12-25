/**
 * Welche Sammlungen Seiteninhalte enthalten und unter welcher URL ein Dokument erscheint.
 * Ohne Server-Abhängigkeiten, damit Tests und Oberfläche es nutzen können.
 */

export const CONTENT_COLLECTIONS = [
  "cityServicePages",
  "cityLandingPages",
  "seoLandingPages_umzugshelden",
  "projects_umzugshelden",
  "blogPages_umzugshelden",
  "cityServiceTemplates",
  "cityLandingTemplates",
] as const;

export type ContentCollection = (typeof CONTENT_COLLECTIONS)[number];

export function collectionOf(documentPath: string) {
  return documentPath.split("/")[0] ?? "";
}

export function isContentPath(documentPath: string) {
  const parts = documentPath.split("/");
  return parts.length === 2 && (CONTENT_COLLECTIONS as readonly string[]).includes(parts[0]);
}

export function isTemplatePath(documentPath: string) {
  const collection = collectionOf(documentPath);
  return collection === "cityServiceTemplates" || collection === "cityLandingTemplates";
}

type PageData = Record<string, unknown> | null | undefined;

const text = (value: unknown) => (typeof value === "string" ? value : "");

/** Kennung einer Vorlage in Verlauf und Ereignissen: `vorlage:<leistung>` bzw. `vorlage:stadt`. */
export function templateKey(documentPath: string, data?: PageData) {
  if (collectionOf(documentPath) === "cityLandingTemplates") return "vorlage:stadt";
  return `vorlage:${text(data?.serviceKey) || documentPath.split("__").at(-1) || "unbekannt"}`;
}

/** Öffentlicher Pfad (dekodiert) eines Inhaltsdokuments; "" wenn nicht ableitbar. */
export function contentPathOf(documentPath: string, data: PageData) {
  const [collection, id = ""] = documentPath.split("/");
  const parts = id.split("__");
  switch (collection) {
    case "cityServicePages": {
      const citySlug = text(data?.citySlug) || parts[1];
      const serviceKey = text(data?.serviceKey) || parts[2];
      return citySlug && serviceKey ? `/stadt/${citySlug}/${serviceKey}` : "";
    }
    case "cityLandingPages": {
      const citySlug = text(data?.citySlug) || parts[1];
      return citySlug ? `/stadt/${citySlug}` : "";
    }
    case "seoLandingPages_umzugshelden": {
      const keywordSlug = text(data?.keywordSlug) || parts[0];
      const citySlug = text(data?.citySlug) || parts[1];
      return keywordSlug && citySlug ? `/landingpage/${keywordSlug}/${citySlug}` : "";
    }
    case "projects_umzugshelden":
      return text(data?.slug) ? `/projekte/${text(data?.slug)}` : "";
    case "blogPages_umzugshelden": {
      const path = text(data?.path) || [data?.mainCategory, data?.subcategorySlug, data?.slug].map(text).filter(Boolean).join("/");
      return path ? `/blog/${path}` : "";
    }
    case "cityServiceTemplates":
    case "cityLandingTemplates":
      return templateKey(documentPath, data);
    default:
      return "";
  }
}

/** Alte und umgeleitete Adressen auf die heutige URL zusammenführen (Umlaute, Groß-/Kleinschreibung, Schrägstrich). */
const PATH_ALIASES: Record<string, string> = { "/entruempelung": "/entrümpelung" };

/** Vergleichsform einer URL oder eines Pfads: dekodiert, ohne Domain, Anker und Schrägstrich am Ende. */
export function normalizePagePath(urlOrPath: string, aliases: Record<string, string> = PATH_ALIASES) {
  let path = urlOrPath.trim();
  try {
    if (/^https?:\/\//iu.test(path)) path = new URL(path).pathname;
    path = decodeURI(path);
  } catch {
    // ungültig kodiert: so lassen
  }
  path = path.replace(/[?#].*$/u, "").replace(/\/+$/u, "").toLocaleLowerCase("de-DE") || "/";
  return aliases[path] ?? path;
}
