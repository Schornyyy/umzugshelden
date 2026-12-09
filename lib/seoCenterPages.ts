import "server-only";

import { createHash } from "node:crypto";
import { XMLParser } from "fast-xml-parser";
import { z } from "zod";
import { getAdminDatabase } from "@/lib/firebaseAdmin";
import { generateGeminiJson } from "@/lib/gemini";
import { generationSiteUrl } from "@/lib/generationPagePolicy";
import { SEO_LANDING_PAGE_COLLECTION } from "@/lib/seoLandingPages";
import { cities, cityCoordinates } from "@/statics/Lists";
import { CITY_SERVICE_KEYS, type CityServiceKey } from "@/types/city/CityServicePage";
import type { SeoCenterPage, SeoPageType } from "@/types/seo/SeoCenter";
import { slugify } from "@/utils/slugify";

export const SEO_PAGE_COLLECTION = "seoCenterPages";
const BLOG_COLLECTION = "blogPages_umzugshelden";
const HOME_CITY = "Olpe";
const SEARCH_RADIUS_KM = 10;
const AI_KEYWORD_BATCH = 40;

/** Suchbegriff je Dienstleistung, wie Kunden lokal suchen. */
const SERVICE_KEYWORDS: Record<CityServiceKey, string> = {
  umzugsservice: "Umzugsunternehmen",
  entruempelung: "Entrümpelung",
  anstricharbeiten: "Wände streichen lassen",
  "moebel-service": "Möbelmontage",
  "senior-umzug": "Seniorenumzug",
};

export function seoPageId(path: string) {
  return createHash("sha256").update(path).digest("hex").slice(0, 20);
}

function cityFromSlug(slug: string) {
  return cities.find((city) => slugify(city) === slug) ?? null;
}

function coordinateFor(city: string | null) {
  const coordinates = cityCoordinates[city ?? HOME_CITY] ?? cityCoordinates[HOME_CITY];
  return `${coordinates.lat},${coordinates.lng},${SEARCH_RADIUS_KM}`;
}

function classify(path: string): { pageType: SeoPageType; city: string | null; serviceKey?: CityServiceKey } {
  const segments = path.split("/").filter(Boolean).map((segment) => decodeURIComponent(segment));
  if (!segments.length) return { pageType: "home", city: null };
  if (segments[0] === "stadt" && segments.length === 2) return { pageType: "stadt", city: cityFromSlug(segments[1]) };
  if (segments[0] === "stadt" && segments.length === 3 && (CITY_SERVICE_KEYS as readonly string[]).includes(segments[2])) {
    return { pageType: "stadt-service", city: cityFromSlug(segments[1]), serviceKey: segments[2] as CityServiceKey };
  }
  if (segments[0] === "blog" && segments.length > 1) return { pageType: "blog", city: null };
  if (segments[0] === "landingpage" && segments.length === 3) return { pageType: "seo-landing", city: cityFromSlug(segments[2]) };
  if (segments[0] === "projekte" && segments.length === 2) return { pageType: "projekt", city: null };
  return { pageType: "static", city: null };
}

/** Alle URLs aus der Sitemap (Index + Unter-Sitemaps). */
export async function fetchSitemapUrls(origin = generationSiteUrl()): Promise<string[]> {
  const parser = new XMLParser({ ignoreAttributes: true });
  const fetchXml = async (url: string) => {
    const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(30_000) });
    if (!response.ok) throw new Error(`Sitemap ${url} antwortete mit HTTP ${response.status}.`);
    return parser.parse(await response.text());
  };
  const asArray = <T,>(value: T | T[] | undefined) => (Array.isArray(value) ? value : value ? [value] : []);
  const root = await fetchXml(`${origin}/sitemap.xml`);
  const childSitemaps = asArray<{ loc: string }>(root.sitemapindex?.sitemap).map((entry) => entry.loc);
  const urls = asArray<{ loc: string }>(root.urlset?.url).map((entry) => entry.loc);
  for (const child of childSitemaps) {
    const xml = await fetchXml(child);
    urls.push(...asArray<{ loc: string }>(xml.urlset?.url).map((entry) => entry.loc));
  }
  return [...new Set(urls.filter(Boolean))];
}

const aiKeywordSchema = z.object({
  keywords: z.array(z.object({ path: z.string(), keyword: z.string().trim().min(3).max(80) })),
});

/** KI-Vorschlag für Seiten ohne eindeutige Regel (Startseite, statische Seiten, Projekte). */
async function suggestKeywords(pages: Array<{ path: string; pageType: SeoPageType }>) {
  const result = new Map<string, string>();
  for (let offset = 0; offset < pages.length; offset += AI_KEYWORD_BATCH) {
    const batch = pages.slice(offset, offset + AI_KEYWORD_BATCH);
    const response = await generateGeminiJson({
      temperature: 0.2,
      timeoutMs: 45_000,
      maxOutputTokens: 4_096,
      thinkingBudget: 0,
      systemInstruction: `Du bist SEO-Stratege für die Umzugshelden, ein regionales Umzugs- und Dienstleistungsunternehmen mit Sitz in Olpe (Sauerland/Südwestfalen).
Lege für jede Seite genau ein Haupt-Keyword fest, für das die Seite bei Google ranken soll: so, wie Kunden tatsächlich suchen (deutsch, kleingeschrieben oder natürlich geschrieben, 2–5 Wörter).
Lokale Dienstleistungsseiten bekommen einen Ortsbezug zu Olpe. Rechtliche Seiten (Impressum, Datenschutz, AGB) bekommen das Markenkeyword "umzugshelden".
Keine zwei Seiten dürfen dasselbe Keyword bekommen.
Antworte ausschließlich als JSON: {"keywords":[{"path":string,"keyword":string}]}`,
      prompt: JSON.stringify({ pages: batch }),
    });
    for (const entry of aiKeywordSchema.parse(response).keywords) result.set(entry.path, entry.keyword);
  }
  return result;
}

/**
 * Gleicht die Seitenliste mit der Sitemap ab und legt Keywords fest.
 * Manuell gesetzte Keywords werden nie überschrieben.
 */
export async function syncSeoPagesFromSitemap(ownerId: string) {
  const database = getAdminDatabase();
  const origin = generationSiteUrl();
  const [urls, existingSnapshot, blogs, landings] = await Promise.all([
    fetchSitemapUrls(origin),
    database.collection(SEO_PAGE_COLLECTION).where("ownerId", "==", ownerId).get(),
    database.collection(BLOG_COLLECTION).select("path", "primaryKeyword", "keywords").get(),
    database.collection(SEO_LANDING_PAGE_COLLECTION).select("keywordSlug", "citySlug", "keyword", "cityName").get(),
  ]);
  const existing = new Map(existingSnapshot.docs.map((document) => [document.id, document.data() as SeoCenterPage]));
  const blogKeywords = new Map(blogs.docs.map((document) => [
    `/blog/${document.get("path")}`,
    String(document.get("primaryKeyword") || (document.get("keywords") ?? [])[0] || ""),
  ]));
  const landingKeywords = new Map(landings.docs.map((document) => [
    `/landingpage/${document.get("keywordSlug")}/${document.get("citySlug")}`,
    `${document.get("keyword")} ${document.get("cityName")}`,
  ]));

  const now = Date.now();
  const planned = urls.flatMap((rawUrl) => {
    let path: string;
    try {
      path = decodeURI(new URL(rawUrl).pathname).replace(/\/+$/u, "") || "/";
    } catch {
      return [];
    }
    const { pageType, city, serviceKey } = classify(path);
    let keyword = "";
    if (pageType === "stadt-service" && city && serviceKey) keyword = `${SERVICE_KEYWORDS[serviceKey]} ${city}`;
    else if (pageType === "stadt" && city) keyword = `Umzug und Entrümpelung ${city}`;
    else if (pageType === "blog") keyword = blogKeywords.get(path) ?? "";
    else if (pageType === "seo-landing") keyword = landingKeywords.get(path) ?? "";
    return [{ id: seoPageId(path), url: `${origin}${encodeURI(path === "/" ? "" : path)}` || origin, path, pageType, city, keyword }];
  });

  const needsAi = planned.filter((page) => {
    const current = existing.get(page.id);
    return !page.keyword && !current?.keyword;
  });
  const aiKeywords = needsAi.length ? await suggestKeywords(needsAi.map(({ path, pageType }) => ({ path, pageType }))) : new Map<string, string>();

  const writes: Array<{ id: string; data: Partial<SeoCenterPage> }> = planned.map((page) => {
    const current = existing.get(page.id);
    const keepCurrent = current?.keyword && (current.keywordSource === "manual" || current.keywordSource === "autopilot" || !page.keyword);
    const keyword = keepCurrent ? current!.keyword : page.keyword || aiKeywords.get(page.path) || "";
    return {
      id: page.id,
      data: {
        id: page.id,
        ownerId,
        url: page.url,
        path: page.path,
        pageType: page.pageType,
        keyword,
        keywordSource: keepCurrent ? current!.keywordSource : page.keyword ? "rule" : "ai",
        locationName: page.city ?? HOME_CITY,
        locationCoordinate: coordinateFor(page.city),
        editable: page.pageType !== "home" && page.pageType !== "static",
        inSitemap: true,
        ...(current
          ? {}
          : {
              lastAuditId: null,
              lastAuditAt: null,
              score: null,
              rank: null,
              rankHistory: [],
              rankCheckedAt: null,
              openIssues: 0,
              createdAt: now,
            }),
        updatedAt: now,
      },
    };
  });
  const plannedIds = new Set(planned.map((page) => page.id));
  const removed = [...existing.keys()].filter((id) => !plannedIds.has(id) && existing.get(id)?.inSitemap !== false);

  for (let offset = 0; offset < writes.length + removed.length; offset += 400) {
    const batch = database.batch();
    writes.slice(offset, offset + 400).forEach((write) =>
      batch.set(database.collection(SEO_PAGE_COLLECTION).doc(write.id), write.data, { merge: true }),
    );
    removed.slice(Math.max(0, offset - writes.length), Math.max(0, offset - writes.length) + 400).forEach((id) =>
      batch.set(database.collection(SEO_PAGE_COLLECTION).doc(id), { inSitemap: false, updatedAt: now }, { merge: true }),
    );
    await batch.commit();
  }
  return { total: planned.length, created: planned.filter((page) => !existing.has(page.id)).length, aiKeywords: aiKeywords.size, removed: removed.length };
}

export async function listSeoPages(ownerId: string): Promise<SeoCenterPage[]> {
  const snapshot = await getAdminDatabase().collection(SEO_PAGE_COLLECTION).where("ownerId", "==", ownerId).get();
  return snapshot.docs
    .map((document) => document.data() as SeoCenterPage)
    .sort((left, right) => left.path.localeCompare(right.path, "de"));
}
