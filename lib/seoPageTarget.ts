import "server-only";

import { revalidatePath } from "next/cache";
import {
  CITY_LANDING_PAGE_COLLECTION,
  CITY_SERVICE_PAGE_COLLECTION,
  cityLandingPageId,
  cityLandingTemplateId,
  cityServicePageId,
  cityServiceTemplateId,
} from "@/lib/cityPageIds";
import { loadCityTemplates } from "@/lib/cityLocalization";
import { getAdminDatabase } from "@/lib/firebaseAdmin";
import { PROJECT_COLLECTION } from "@/lib/projects";
import { SEO_LANDING_PAGE_COLLECTION, seoLandingPageId } from "@/lib/seoLandingPages";
import { cities } from "@/statics/Lists";
import { CITY_SERVICE_KEYS, type CityServiceBlock, type CityServiceKey } from "@/types/city/CityServicePage";
import type { SeoCenterPage } from "@/types/seo/SeoCenter";
import { slugify } from "@/utils/slugify";

/**
 * Wo die Inhalte einer SEO-Seite gespeichert sind (Stadtseite, Landingpage,
 * Projekt, Blog) – gemeinsam genutzt von Analyse und KI-Umsetzung.
 */

const BLOG_COLLECTION = "blogPages_umzugshelden";

export type EditableTarget = {
  reference: FirebaseFirestore.DocumentReference;
  /** Liefert die aktuellen Blöcke (bei geerbter Vorlage: deren Blöcke). */
  readBlocks: () => Promise<CityServiceBlock[] | null>;
  metaFields: (title: string, description: string) => Record<string, unknown>;
  blockFields: (blocks: CityServiceBlock[]) => Record<string, unknown>;
  /** Pflichtfelder, falls das Dokument noch nicht existiert (Stadtseiten). */
  baseFields?: Record<string, unknown>;
  serviceKey?: CityServiceKey;
  cityName?: string;
};

/** Seite neu erzeugen lassen; ein Fehler dabei darf die gespeicherte Änderung nicht als fehlgeschlagen melden. */
export function revalidateSafely(path: string) {
  try {
    revalidatePath(path);
  } catch (error) {
    console.warn("Revalidierung fehlgeschlagen", path, error);
  }
}

function segmentsOf(path: string) {
  return path.split("/").filter(Boolean).map((segment) => decodeURIComponent(segment));
}

export async function resolveTarget(siteOwnerId: string, page: SeoCenterPage): Promise<EditableTarget> {
  const database = getAdminDatabase();
  const segments = segmentsOf(page.path);
  const now = Date.now();

  if (page.pageType === "stadt" || page.pageType === "stadt-service") {
    const citySlug = segments[1];
    const cityName = cities.find((city) => slugify(city) === citySlug) ?? page.locationName;
    const serviceKey = page.pageType === "stadt-service" ? (segments[2] as CityServiceKey) : undefined;
    if (serviceKey && !(CITY_SERVICE_KEYS as readonly string[]).includes(serviceKey)) throw new Error("Unbekannte Dienstleistung.");
    const reference = serviceKey
      ? database.collection(CITY_SERVICE_PAGE_COLLECTION).doc(cityServicePageId(siteOwnerId, citySlug, serviceKey))
      : database.collection(CITY_LANDING_PAGE_COLLECTION).doc(cityLandingPageId(siteOwnerId, citySlug));
    return {
      reference,
      serviceKey,
      cityName,
      baseFields: {
        id: reference.id,
        ownerId: siteOwnerId,
        cityName,
        citySlug,
        ...(serviceKey
          ? { serviceKey, templateId: cityServiceTemplateId(siteOwnerId, serviceKey) }
          : { templateId: cityLandingTemplateId(siteOwnerId) }),
        published: true,
        createdAt: now,
      },
      readBlocks: async () => {
        const current = (await reference.get()).data();
        if (current?.inheritTemplate === false && Array.isArray(current.blocks) && current.blocks.length) return current.blocks;
        // Seite erbt noch die Vorlage: deren Blöcke werden zur eigenen Seite
        const templates = await loadCityTemplates(siteOwnerId);
        return structuredClone(templates[serviceKey ?? "stadt"].blocks);
      },
      metaFields: (title, description) => ({ "seo.title": title, "seo.description": description }),
      blockFields: (blocks) => ({ blocks, inheritTemplate: false }),
    };
  }

  if (page.pageType === "seo-landing") {
    const reference = database.collection(SEO_LANDING_PAGE_COLLECTION).doc(seoLandingPageId(segments[1], segments[2]));
    return {
      reference,
      cityName: page.locationName,
      readBlocks: async () => ((await reference.get()).get("blocks") as CityServiceBlock[]) ?? null,
      metaFields: (title, description) => ({ metaTitle: title, metaDescription: description }),
      blockFields: (blocks) => ({ blocks }),
    };
  }

  if (page.pageType === "projekt") {
    const snapshot = await database.collection(PROJECT_COLLECTION).where("slug", "==", segments[1]).limit(1).get();
    const document = snapshot.docs[0];
    if (!document) throw new Error("Projekt nicht gefunden.");
    return {
      reference: document.ref,
      cityName: String(document.get("cityName") || ""),
      serviceKey: document.get("serviceKey") as CityServiceKey,
      readBlocks: async () => ((await document.ref.get()).get("blocks") as CityServiceBlock[]) ?? null,
      metaFields: (title, description) => ({ metaTitle: title, metaDescription: description }),
      blockFields: (blocks) => ({ blocks }),
    };
  }

  if (page.pageType === "blog") {
    const blogPath = segments.slice(1).join("/");
    const snapshot = await database.collection(BLOG_COLLECTION).where("path", "==", blogPath).limit(1).get();
    // Gespeicherte Pfade können Umlaute enthalten („entrümpelung/…“), die URL nicht – dann über den Slug suchen
    const bySlug = snapshot.empty ? await database.collection(BLOG_COLLECTION).where("slug", "==", segments.at(-1) ?? "").get() : null;
    const document =
      snapshot.docs[0] ??
      bySlug?.docs.find((candidate) => String(candidate.get("path") ?? "").split("/").map(slugify).join("/") === blogPath.split("/").map(slugify).join("/")) ??
      bySlug?.docs[0];
    if (!document) throw new Error("Blogartikel nicht gefunden.");
    return {
      reference: document.ref,
      readBlocks: async () => {
        const blocks = (await document.ref.get()).get("serviceBlocks");
        return Array.isArray(blocks) && blocks.length ? (blocks as CityServiceBlock[]) : null;
      },
      // Der Blog-Titel ist zugleich die sichtbare H1 und bleibt deshalb unverändert.
      metaFields: (_title, description) => ({ meta_description: description }),
      blockFields: (blocks) => ({ serviceBlocks: blocks }),
    };
  }

  throw new Error("Diese Seite liegt im Code und kann nicht automatisch geändert werden.");
}

/** Blöcke einer Seite oder null (statische Seite / kein Pagebuilder). */
export async function readSeoPageBlocks(ownerId: string, page: SeoCenterPage) {
  if (!page.editable) return null;
  try {
    return await (await resolveTarget(ownerId, page)).readBlocks();
  } catch {
    return null;
  }
}

/** Letzte Änderung der gespeicherten Inhalte (statische Seiten und Seiten ohne Dokument: null). */
export async function readSeoPageUpdatedAt(ownerId: string, page: SeoCenterPage) {
  if (!page.editable) return null;
  try {
    const value = (await (await resolveTarget(ownerId, page)).reference.get()).get("updatedAt");
    const time = typeof value === "number" ? value : typeof value?.toMillis === "function" ? value.toMillis() : Date.parse(String(value ?? ""));
    return Number.isFinite(time) ? (time as number) : null;
  } catch {
    return null;
  }
}

const TEXT_KEYS = ["heading", "title", "text", "intro", "description", "paragraphs", "cards", "items", "steps", "factors"] as const;

/** Kompakte Gliederung der Pagebuilder-Blöcke für KI-Prompts (id, Typ, Überschrift, Textauszug). */
export function blockOutline(blocks: readonly CityServiceBlock[]) {
  return blocks.map((block) => {
    const record = block as unknown as Record<string, unknown>;
    const texts = TEXT_KEYS.flatMap((key) => (record[key] === undefined ? [] : [JSON.stringify(record[key])]));
    const joined = texts.join(" ");
    return {
      id: block.id,
      type: block.type,
      enabled: block.enabled,
      heading: String(record.heading ?? record.title ?? ""),
      words: joined.split(/\s+/u).filter(Boolean).length,
    };
  });
}
