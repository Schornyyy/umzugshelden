import "server-only";

import { generationSiteUrl } from "@/lib/generationPagePolicy";
import { parseBreadcrumb } from "@/lib/serpBreadcrumb";
import type { SeoMapsResult, SeoSerpResult } from "@/types/seo/SeoCenter";

const API_BASE = "https://api.dataforseo.com/v3";
const REQUEST_TIMEOUT_MS = 40_000;
const GOOGLE_HOST = /(^|\.)google\.[a-z.]+$/iu;

function authorization() {
  const login = process.env.DATAFORSEO_LOGIN?.trim();
  const password = process.env.DATAFORSEO_PASSWORD?.trim();
  if (!login || !password) throw new Error("DATAFORSEO_LOGIN/DATAFORSEO_PASSWORD fehlen in der Umgebung.");
  return `Basic ${Buffer.from(`${login}:${password}`).toString("base64")}`;
}

export function ownDomain() {
  return new URL(generationSiteUrl()).hostname.replace(/^www\./u, "").toLowerCase();
}

function isOwnDomain(domain: string) {
  const own = ownDomain();
  const normalized = domain.replace(/^www\./u, "").toLowerCase();
  return normalized === own || normalized.endsWith(`.${own}`);
}

type DataForSeoResponse = {
  status_code: number;
  status_message: string;
  cost: number;
  tasks?: Array<{ status_code: number; status_message: string; result?: Array<{ items?: Array<Record<string, unknown>> }> }>;
};

/** Vorübergehende Serverfehler bei Google/DataForSEO (z. B. „Internal SE Server Error“) – erneut versuchen lohnt sich. Timeouts nicht, sonst reicht das 60-s-Limit nicht. */
const RETRYABLE = /internal|temporar|try again|too many|rate limit|HTTP (?:429|5\d\d)/iu;
const RETRIES = 2;

async function postOnce(path: string, task: Record<string, unknown>) {
  const response = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: { authorization: authorization(), "content-type": "application/json" },
    body: JSON.stringify([task]),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`DataForSEO antwortete mit HTTP ${response.status}.`);
  const json = (await response.json()) as DataForSeoResponse;
  const resultTask = json.tasks?.[0];
  if (json.status_code !== 20000 || !resultTask || resultTask.status_code !== 20000) {
    throw new Error(`DataForSEO: ${resultTask?.status_message ?? json.status_message}`);
  }
  return { items: resultTask.result?.[0]?.items ?? [], cost: Number(json.cost) || 0 };
}

async function post(path: string, task: Record<string, unknown>) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await postOnce(path, task);
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (attempt >= RETRIES || !RETRYABLE.test(message)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1_500 * (attempt + 1)));
    }
  }
}

const str = (value: unknown) => (typeof value === "string" ? value : "");

/** Branchenbücher, Kleinanzeigen und Portale: ranken oft, taugen aber nicht als inhaltliches Vorbild. */
const DIRECTORY_DOMAINS =
  /(^|\.)(kleinanzeigen|gelbeseiten|dasoertliche|dastelefonbuch|11880|meinestadt|yelp|mapquest|golocal|cylex|trustlocal|werkenntdenbesten|branchenbuch|gewusst-wo|wlw|kennstdueinen|provenexpert|trustpilot|tripadvisor|facebook|instagram|linkedin|youtube|my-hammer|check24|northdata|firmenwissen|stadtbranchenbuch|hotfrog|infobel|marktplatz-mittelstand|unternehmensverzeichnis)\./iu;

export function isDirectoryDomain(domain: string) {
  return DIRECTORY_DOMAINS.test(domain.toLowerCase());
}

/**
 * Löst eine Google-goto-Weiterleitung zur echten Ziel-URL auf (max. 3 Sprünge).
 * Liefert null, wenn Google eine Zwischenseite statt einer Weiterleitung zeigt.
 */
export async function resolveGoogleRedirect(url: string): Promise<string | null> {
  let current = url;
  for (let hop = 0; hop < 3; hop += 1) {
    const response = await fetch(current, {
      redirect: "manual",
      headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" },
      signal: AbortSignal.timeout(3_000),
      cache: "no-store",
    });
    const location = response.headers.get("location");
    if (!location) return null;
    current = new URL(location, current).toString();
    if (!GOOGLE_HOST.test(new URL(current).hostname)) return current;
  }
  return null;
}

/** Organische Google-Top-10 aus Sicht eines Ortes. */
export async function fetchOrganicSerp(input: { keyword: string; locationCoordinate: string }) {
  const { items, cost } = await post("/serp/google/organic/live/advanced", {
    keyword: input.keyword,
    location_coordinate: input.locationCoordinate,
    language_code: "de",
    device: "desktop",
    depth: 10,
  });
  const results: SeoSerpResult[] = [];
  for (const item of items) {
    if (item.type !== "organic") continue;
    const rawDomain = str(item.domain);
    const fromBreadcrumb = parseBreadcrumb(str(item.breadcrumb));
    const usesRedirect = GOOGLE_HOST.test(rawDomain);
    const domain = usesRedirect ? fromBreadcrumb?.domain ?? rawDomain : rawDomain.replace(/^www\./u, "");
    const url = usesRedirect ? fromBreadcrumb?.url ?? "" : str(item.url);
    results.push({
      rank: Number(item.rank_group) || results.length + 1,
      domain,
      url,
      urlIsExact: !usesRedirect || Boolean(fromBreadcrumb?.exact),
      ...(usesRedirect ? { redirectUrl: str(item.url) } : {}),
      title: str(item.title),
      description: str(item.description),
      isOwn: isOwnDomain(domain),
    });
  }
  const own = results.find((result) => result.isOwn);
  return {
    results: results.slice(0, 10),
    features: [...new Set(items.map((item) => str(item.type)).filter((type) => type && type !== "organic"))],
    ownRank: own?.rank ?? null,
    ownUrl: own?.url ?? null,
    cost,
  };
}

/** Google-Maps-Treffer (Local Pack / Maps) für ein lokales Keyword. */
/**
 * Google-Maps-Ergebnisse aus Sicht eines Suchenden am Ort. Das Keyword sollte
 * ohne Ortsnamen sein („Umzugsunternehmen“) – mit Ortsnamen zeigt Google oft nur
 * einen einzigen „besten Treffer“.
 */
export async function fetchMapsRanking(input: { keyword: string; locationCoordinate: string; zoom?: number }) {
  const [lat, lng] = input.locationCoordinate.split(",");
  const { items, cost } = await post("/serp/google/maps/live/advanced", {
    keyword: input.keyword,
    // Zoom 12 = Kartenansicht über einen Ort (13 zeigt oft nur 3 Treffer, 11 die halbe Region)
    location_coordinate: `${lat},${lng},${input.zoom ?? 12}z`,
    language_code: "de",
    depth: 20,
  });
  const results: SeoMapsResult[] = items
    .filter((item) => item.type === "maps_search")
    .map((item, index) => {
      const rating = item.rating as { value?: number; votes_count?: number } | undefined;
      const domain = str(item.domain).replace(/^www\./u, "").toLowerCase();
      return {
        rank: Number(item.rank_group) || index + 1,
        title: str(item.title),
        domain,
        rating: typeof rating?.value === "number" ? rating.value : null,
        reviews: Number(rating?.votes_count) || 0,
        category: str(item.category),
        address: str(item.address),
        isOwn: Boolean(domain) && isOwnDomain(domain),
        latitude: typeof item.latitude === "number" ? item.latitude : null,
        longitude: typeof item.longitude === "number" ? item.longitude : null,
        city: str((item.address_info as { city?: unknown } | undefined)?.city),
        photos: Number(item.total_photos) || 0,
        claimed: item.is_claimed === true,
        additionalCategories: Array.isArray(item.additional_categories) ? item.additional_categories.map(str).filter(Boolean) : [],
      };
    });
  return { results, ownRank: results.find((result) => result.isOwn)?.rank ?? null, cost };
}
