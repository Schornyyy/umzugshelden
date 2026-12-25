import { assertDataForSeoBudget, recordDataForSeoCost } from "@/lib/dataForSeoBudget";
import "server-only";

import { generationSiteUrl } from "@/lib/generationPagePolicy";
import { parseBreadcrumb } from "@/lib/serpBreadcrumb";
import type { SeoMapsResult, SeoSerpResult } from "@/types/seo/SeoCenter";

const API_BASE = "https://api.dataforseo.com/v3";
const REQUEST_TIMEOUT_MS = 40_000;
const GOOGLE_HOST = /(^|\.)google\.[a-z.]+$/iu;

export const DATAFORSEO_MISSING_MESSAGE = "DATAFORSEO_LOGIN/DATAFORSEO_PASSWORD fehlen auf diesem Server – er überspringt SEO-Analysen und Rankings.";

export const DATAFORSEO_REJECTED_MESSAGE =
  "DataForSEO lehnt die Zugangsdaten dieses Servers ab (HTTP 401) – DATAFORSEO_LOGIN und DATAFORSEO_PASSWORD prüfen (API-Passwort aus dem DataForSEO-Dashboard unter „API Access“, nicht das Konto-Passwort, ohne Anführungszeichen).";

/** Nach abgelehnten Zugangsdaten zieht sich dieser Server so lange zurück – andere Server (z. B. lokal) arbeiten weiter. */
const AUTH_BACKOFF_MS = 15 * 60 * 1_000;
let authRejectedUntil = 0;

/** Zugangsdaten abgelehnt: nichts wurde abgefragt, die Seite kommt auf einem Server mit gültigem Zugang dran. */
export class DataForSeoAuthError extends Error {
  constructor() {
    super(DATAFORSEO_REJECTED_MESSAGE);
    this.name = "DataForSeoAuthError";
  }
}

/** Hat dieser Server (gültigen) Zugang zu DataForSEO? Lokal und auf Vercel getrennt gesetzt. */
export function isDataForSeoConfigured() {
  return Boolean(process.env.DATAFORSEO_LOGIN?.trim() && process.env.DATAFORSEO_PASSWORD?.trim()) && Date.now() >= authRejectedUntil;
}

/** Warum dieser Server gerade nichts bei DataForSEO abfragt. */
export function dataForSeoUnavailableMessage() {
  return Date.now() < authRejectedUntil ? DATAFORSEO_REJECTED_MESSAGE : DATAFORSEO_MISSING_MESSAGE;
}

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
  tasks?: Array<{ status_code: number; status_message: string; result?: Array<Record<string, unknown> & { items?: Array<Record<string, unknown>> }> | null }>;
};

/** Vorübergehende Serverfehler bei Google/DataForSEO (z. B. „Internal SE Server Error“) – erneut versuchen lohnt sich. Timeouts nicht, sonst reicht das 60-s-Limit nicht. */
const RETRYABLE = /internal|temporar|try again|too many|rate limit|HTTP (?:429|5\d\d)/iu;
const RETRIES = 2;

/**
 * Höchstens so viele DataForSEO-Anfragen gleichzeitig je Server: Bei zu vielen parallelen
 * Live-Abfragen stauen sie sich bei DataForSEO und laufen in die Zeitüberschreitung.
 */
const MAX_PARALLEL_REQUESTS = 12;
/** Länger wird nicht auf einen freien Platz gewartet – die Seite kommt dann später erneut dran. */
const SLOT_WAIT_MS = 25_000;
let activeRequests = 0;
const waitingRequests: Array<() => void> = [];

/** Kein Fehler von DataForSEO: Es wurde nichts abgefragt (und nichts berechnet). */
export class DataForSeoBusyError extends Error {
  constructor() {
    super("DataForSEO ausgelastet – die Seite wird später erneut versucht");
    this.name = "DataForSeoBusyError";
  }
}

function acquireSlot() {
  if (activeRequests < MAX_PARALLEL_REQUESTS) {
    activeRequests += 1;
    return Promise.resolve();
  }
  return new Promise<void>((resolve, reject) => {
    const grant = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      const index = waitingRequests.indexOf(grant);
      if (index >= 0) waitingRequests.splice(index, 1);
      reject(new DataForSeoBusyError());
    }, SLOT_WAIT_MS);
    waitingRequests.push(grant);
  });
}

/** Platz direkt an die nächste wartende Anfrage weitergeben. */
function releaseSlot() {
  const next = waitingRequests.shift();
  if (next) next();
  else activeRequests -= 1;
}

async function postOnce(path: string, task: Record<string, unknown>, timeoutMs: number) {
  if (Date.now() < authRejectedUntil) throw new DataForSeoAuthError();
  await assertDataForSeoBudget();
  await acquireSlot();
  try {
    const response = await postUnlimited(path, task, timeoutMs);
    await recordDataForSeoCost(response.cost);
    return response;
  } finally {
    releaseSlot();
  }
}

async function postUnlimited(path: string, task: Record<string, unknown>, timeoutMs: number) {
  const response = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: { authorization: authorization(), "content-type": "application/json" },
    body: JSON.stringify([task]),
    signal: AbortSignal.timeout(timeoutMs),
    cache: "no-store",
  }).catch((error: unknown) => {
    // Lesbare Meldung statt DOMException; der Lauf versucht die Seite später erneut
    if (error instanceof DOMException && (error.name === "TimeoutError" || error.name === "AbortError")) {
      throw new Error(`DataForSEO: keine Antwort nach ${Math.round(timeoutMs / 1_000)} s`);
    }
    throw error;
  });
  if (response.status === 401) {
    authRejectedUntil = Date.now() + AUTH_BACKOFF_MS;
    console.warn(DATAFORSEO_REJECTED_MESSAGE);
    throw new DataForSeoAuthError();
  }
  if (!response.ok) throw new Error(`DataForSEO antwortete mit HTTP ${response.status}.`);
  const json = (await response.json()) as DataForSeoResponse;
  const resultTask = json.tasks?.[0];
  if (json.status_code !== 20000 || !resultTask || resultTask.status_code !== 20000) {
    throw new Error(`DataForSEO: ${resultTask?.status_message ?? json.status_message}`);
  }
  const result = resultTask.result ?? [];
  return { items: result[0]?.items ?? [], result, cost: Number(json.cost) || 0 };
}

async function post(path: string, task: Record<string, unknown>, timeoutMs = REQUEST_TIMEOUT_MS) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await postOnce(path, task, timeoutMs);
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
export async function fetchMapsRanking(input: { keyword: string; locationCoordinate: string; zoom?: number; timeoutMs?: number }) {
  const [lat, lng] = input.locationCoordinate.split(",");
  const { items, cost } = await post(
    "/serp/google/maps/live/advanced",
    {
      keyword: input.keyword,
      // Zoom 12 = Kartenansicht über einen Ort (13 zeigt oft nur 3 Treffer, 11 die halbe Region)
      location_coordinate: `${lat},${lng},${input.zoom ?? 12}z`,
      language_code: "de",
      depth: 20,
    },
    input.timeoutMs,
  ).catch((error: unknown) => {
    // Google zeigt für manche Suchen (z. B. „Seniorenumzug <Ort>“) keine Karte – das ist kein Fehler
    if (error instanceof Error && /No Search Results/iu.test(error.message)) return { items: [] as Array<Record<string, unknown>>, cost: 0 };
    throw error;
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

/** Kennzahlen eines Keywords aus Google Ads (Deutschland, Ø Suchen pro Monat der letzten 12 Monate). */
export type KeywordVolume = {
  keyword: string;
  /** null = unter 10 Suchen pro Monat. */
  volume: number | null;
  cpc: number | null;
  competition: "LOW" | "MEDIUM" | "HIGH" | null;
  /** Suchen der letzten 12 Monate, ältester Monat zuerst. */
  monthly: number[];
};

const GOOGLE_ADS_LOCATION = { location_code: 2276, language_code: "de" };
/** Google Ads nimmt bis zu 1.000 Keywords je Aufgabe (max. 80 Zeichen, 10 Wörter). */
const VOLUME_BATCH = 1_000;

function keywordVolumeOf(item: Record<string, unknown>): KeywordVolume {
  const months = Array.isArray(item.monthly_searches) ? (item.monthly_searches as Array<{ year: number; month: number; search_volume: number | null }>) : [];
  const competition = str(item.competition);
  return {
    keyword: str(item.keyword),
    volume: typeof item.search_volume === "number" ? item.search_volume : null,
    cpc: typeof item.cpc === "number" ? Math.round(item.cpc * 100) / 100 : null,
    competition: competition === "LOW" || competition === "MEDIUM" || competition === "HIGH" ? competition : null,
    monthly: [...months].sort((left, right) => left.year - right.year || left.month - right.month).map((month) => month.search_volume ?? 0),
  };
}

const usableKeyword = (keyword: string) => keyword.length <= 80 && keyword.split(/\s+/u).length <= 10 && !/[^\p{L}\p{N}\s.-]/u.test(keyword);

/** Suchvolumen, Klickpreis und Wettbewerb für viele Keywords (je 1.000 Keywords ca. 0,09 $). */
export async function fetchKeywordVolumes(keywords: string[]) {
  const unique = [...new Set(keywords.map((keyword) => keyword.trim().toLocaleLowerCase("de-DE")).filter(usableKeyword))];
  const volumes: KeywordVolume[] = [];
  let cost = 0;
  for (let offset = 0; offset < unique.length; offset += VOLUME_BATCH) {
    const response = await post("/keywords_data/google_ads/search_volume/live", { keywords: unique.slice(offset, offset + VOLUME_BATCH), ...GOOGLE_ADS_LOCATION });
    volumes.push(...response.result.map(keywordVolumeOf));
    cost += response.cost;
  }
  return { volumes, cost };
}

/** Verwandte Keywords aus dem Google-Ads-Keyword-Planer (bis 20 Start-Keywords, ca. 0,09 $). */
export async function fetchKeywordIdeas(seeds: string[]) {
  const keywords = [...new Set(seeds.map((seed) => seed.trim().toLocaleLowerCase("de-DE")).filter(usableKeyword))].slice(0, 20);
  if (!keywords.length) return { ideas: [] as KeywordVolume[], cost: 0 };
  const response = await post("/keywords_data/google_ads/keywords_for_keywords/live", { keywords, ...GOOGLE_ADS_LOCATION, sort_by: "search_volume" });
  return { ideas: response.result.map(keywordVolumeOf), cost: response.cost };
}
