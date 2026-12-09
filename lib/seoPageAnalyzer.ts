import "server-only";

import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import type { SeoPageMetrics } from "@/types/city/SeoAnalysis";
import type { SeoContentFeatures } from "@/types/seo/SeoCenter";
import { cleanArticleHtml } from "@/lib/blogResearchText";

const MAX_HTML_BYTES = 1_500_000;
const MAX_REDIRECTS = 4;
const REQUEST_TIMEOUT_MS = 5_000;
const stopWords = new Set(
  "aber als am an auch auf aus bei bis das dass dem den der des die ein eine einer eines für hat im in ist mit nach nicht oder sich sie sind so und vom von vor was wie wir zu zum zur ihre ihr ihren mehr über".split(
    " "
  )
);

function decodeHtml(value: string): string {
  const entities: Record<string, string> = {
    amp: "&",
    apos: "'",
    gt: ">",
    lt: "<",
    nbsp: " ",
    quot: '"',
  };
  return value
    .replace(/&#(\d+);/g, (_, code: string) =>
      String.fromCodePoint(Number.parseInt(code, 10))
    )
    .replace(/&#x([\da-f]+);/gi, (_, code: string) =>
      String.fromCodePoint(Number.parseInt(code, 16))
    )
    .replace(/&([a-z]+);/gi, (match, name: string) => entities[name] ?? match)
    .replace(/\s+/g, " ")
    .trim();
}

function stripTags(value: string): string {
  return decodeHtml(value.replace(/<[^>]*>/g, " "));
}

function tagContents(html: string, tag: string): string[] {
  const expression = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, "gi");
  return Array.from(html.matchAll(expression), (match) => stripTags(match[1]))
    .filter(Boolean)
    .slice(0, 50);
}

function attribute(tag: string, name: string): string {
  const match = tag.match(
    new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i")
  );
  return decodeHtml(match?.[1] ?? match?.[2] ?? match?.[3] ?? "");
}

function metaContent(html: string, key: string): string {
  const tags = html.match(/<meta\b[^>]*>/gi) ?? [];
  for (const tag of tags) {
    const name = attribute(tag, "name") || attribute(tag, "property");
    if (name.toLowerCase() === key.toLowerCase()) return attribute(tag, "content");
  }
  return "";
}

function isPrivateAddress(address: string): boolean {
  const normalized = address.toLowerCase().replace(/^::ffff:/, "");
  if (normalized === "::1" || normalized === "::" || normalized.startsWith("fe80:")) {
    return true;
  }
  if (
    normalized.startsWith("fc") ||
    normalized.startsWith("fd") ||
    normalized.startsWith("2001:db8:")
  ) {
    return true;
  }
  if (isIP(normalized) !== 4) return false;
  const [a, b] = normalized.split(".").map(Number);
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) ||
    a >= 224
  );
}

export async function validatePublicUrl(rawUrl: string): Promise<URL> {
  const url = new URL(rawUrl);
  if (!["http:", "https:"].includes(url.protocol)) {
    throw new Error(`Nicht unterstütztes URL-Protokoll: ${rawUrl}`);
  }
  if (url.username || url.password || !url.hostname) {
    throw new Error(`Ungültige URL: ${rawUrl}`);
  }
  if (url.port && !["80", "443"].includes(url.port)) {
    throw new Error(`Nicht erlaubter Port in URL: ${rawUrl}`);
  }
  const addresses = await lookup(url.hostname, { all: true, verbatim: true });
  if (!addresses.length || addresses.some(({ address }) => isPrivateAddress(address))) {
    throw new Error(`Die URL verweist nicht auf eine öffentliche Adresse: ${rawUrl}`);
  }
  return url;
}

async function fetchHtml(rawUrl: string, isAllowedUrl?: (url: string) => boolean): Promise<{
  html: string;
  finalUrl: string;
  statusCode: number;
}> {
  let url = await validatePublicUrl(rawUrl);
  for (let redirect = 0; redirect <= MAX_REDIRECTS; redirect += 1) {
    if (isAllowedUrl && !isAllowedUrl(url.toString())) {
      throw new Error(`Nicht erlaubte Quellseite oder Weiterleitung: ${url}`);
    }
    const response = await fetch(url, {
      headers: {
        accept: "text/html,application/xhtml+xml",
        "user-agent": "UmzugsheldenSEOAnalyzer/1.0",
      },
      redirect: "manual",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location || redirect === MAX_REDIRECTS) {
        throw new Error(`Zu viele oder ungültige Weiterleitungen: ${rawUrl}`);
      }
      url = await validatePublicUrl(new URL(location, url).toString());
      continue;
    }
    if (!response.ok) {
      throw new Error(`${rawUrl} antwortet mit HTTP ${response.status}`);
    }
    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.includes("text/html") && !contentType.includes("application/xhtml")) {
      throw new Error(`${rawUrl} liefert keine HTML-Seite`);
    }
    const declaredLength = Number(response.headers.get("content-length") ?? 0);
    if (declaredLength > MAX_HTML_BYTES) {
      throw new Error(`${rawUrl} ist größer als 1,5 MB`);
    }
    if (!response.body) throw new Error(`${rawUrl} liefert keinen Inhalt`);

    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_HTML_BYTES) {
        await reader.cancel();
        throw new Error(`${rawUrl} ist größer als 1,5 MB`);
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return {
      html: new TextDecoder().decode(bytes),
      finalUrl: url.toString(),
      statusCode: response.status,
    };
  }
  throw new Error(`Abruf fehlgeschlagen: ${rawUrl}`);
}

function collectSchemaTypes(html: string): string[] {
  const scripts = Array.from(
    html.matchAll(
      /<script\b[^>]*type\s*=\s*(?:"application\/ld\+json"|'application\/ld\+json')[^>]*>([\s\S]*?)<\/script>/gi
    ),
    (match) => match[1]
  );
  const types = new Set<string>();
  const visit = (value: unknown) => {
    if (Array.isArray(value)) return value.forEach(visit);
    if (!value || typeof value !== "object") return;
    for (const [key, nested] of Object.entries(value)) {
      if (key === "@type") {
        const values = Array.isArray(nested) ? nested : [nested];
        values.forEach((type) => {
          if (typeof type === "string") types.add(type);
        });
      }
      visit(nested);
    }
  };
  scripts.forEach((script) => {
    try {
      visit(JSON.parse(script));
    } catch {
      // Invalid JSON-LD is ignored as a schema signal.
    }
  });
  return [...types].sort();
}

export async function analyzeSeoPage(
  rawUrl: string,
  trackedKeywords: string[],
  isAllowedUrl?: (url: string) => boolean,
): Promise<SeoPageMetrics> {
  const { html, finalUrl, statusCode } = await fetchHtml(rawUrl, isAllowedUrl);
  return metricsFromHtml(html, finalUrl, statusCode, rawUrl, trackedKeywords);
}

function metricsFromHtml(
  html: string,
  finalUrl: string,
  statusCode: number,
  rawUrl: string,
  trackedKeywords: string[],
): SeoPageMetrics {
  const title = tagContents(html, "title")[0] ?? "";
  const metaDescription = metaContent(html, "description");
  const canonicalTag = (html.match(/<link\b[^>]*rel\s*=\s*(?:"canonical"|'canonical')[^>]*>/i) ??
    html.match(/<link\b[^>]*href[^>]*rel\s*=\s*(?:"canonical"|'canonical')[^>]*>/i))?.[0];
  const canonical = canonicalTag ? attribute(canonicalTag, "href") : "";
  const headings = {
    h1: tagContents(html, "h1"),
    h2: tagContents(html, "h2"),
    h3: tagContents(html, "h3"),
  };
  const content = stripTags(
    html
      .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
      .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
      .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, " ")
  );
  const words = content.toLocaleLowerCase("de").match(/[\p{L}\p{N}-]{3,}/gu) ?? [];
  const frequencies = new Map<string, number>();
  words.forEach((word) => {
    if (!stopWords.has(word)) frequencies.set(word, (frequencies.get(word) ?? 0) + 1);
  });
  const normalizedContent = ` ${content.toLocaleLowerCase("de")} `;
  const keywordMetrics = trackedKeywords.map((keyword) => ({
    keyword,
    count:
      normalizedContent.split(keyword.toLocaleLowerCase("de")).length - 1,
  }));
  const imageTags = html.match(/<img\b[^>]*>/gi) ?? [];
  const linkTags = html.match(/<a\b[^>]*href\s*=[^>]*>/gi) ?? [];
  let internalLinks = 0;
  let externalLinks = 0;
  const origin = new URL(finalUrl).origin;
  linkTags.forEach((tag) => {
    const href = attribute(tag, "href");
    if (!href || href.startsWith("#") || /^(mailto|tel|javascript):/i.test(href)) return;
    try {
      if (new URL(href, finalUrl).origin === origin) internalLinks += 1;
      else externalLinks += 1;
    } catch {
      // Malformed links are not counted.
    }

  });
  const schemaTypes = collectSchemaTypes(html);
  const checks = [
    title.length >= 30 && title.length <= 65,
    metaDescription.length >= 120 && metaDescription.length <= 165,
    headings.h1.length === 1,
    headings.h2.length >= 2,
    words.length >= 500,
    Boolean(canonical),
    schemaTypes.length > 0,
    imageTags.length === 0 || imageTags.every((tag) => Boolean(attribute(tag, "alt"))),
    internalLinks >= 3,
    keywordMetrics.length === 0 || keywordMetrics.some(({ count }) => count > 0),
  ];

  return {
    url: rawUrl,
    finalUrl,
    statusCode,
    title,
    titleLength: title.length,
    metaDescription,
    metaDescriptionLength: metaDescription.length,
    canonical,
    robots: metaContent(html, "robots"),
    headings,
    wordCount: words.length,
    topKeywords: [...frequencies.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .map(([keyword, count]) => ({ keyword, count })),
    trackedKeywords: keywordMetrics,
    schemaTypes,
    images: imageTags.length,
    imagesWithoutAlt: imageTags.filter((tag) => !attribute(tag, "alt")).length,
    internalLinks,
    externalLinks,
    score: checks.filter(Boolean).length * 10,
  };
}

const normalize = (value: string) =>
  value.toLocaleLowerCase("de").replace(/ä/gu, "ae").replace(/ö/gu, "oe").replace(/ü/gu, "ue").replace(/ß/gu, "ss");

/** Alle Wörter des Keywords (ohne Füllwörter) kommen im Text vor. */
function containsKeyword(value: string, keywordWords: string[]) {
  const text = normalize(value);
  return keywordWords.length > 0 && keywordWords.every((word) => text.includes(word));
}

/** Inhalts- und Struktursignale für den Vergleich mit der Konkurrenz. */
function contentFeatures(html: string, text: string, metrics: SeoPageMetrics, keyword: string): SeoContentFeatures {
  const keywordWords = normalize(keyword).split(/\s+/u).filter((word) => word.length > 2 && !stopWords.has(word));
  const words = text.match(/[\p{L}\p{N}-]+/gu) ?? [];
  const sentences = text.split(/[.!?]+(?:\s|$)/u).filter((sentence) => sentence.trim().split(/\s+/u).length >= 3);
  const normalizedWords = words.map(normalize);
  const keywordHits = keywordWords.reduce((sum, word) => sum + normalizedWords.filter((entry) => entry.includes(word)).length, 0);
  const headings = [...metrics.headings.h2, ...metrics.headings.h3].join(" ").toLocaleLowerCase("de");
  const lower = html.toLocaleLowerCase("de");
  return {
    faq: metrics.schemaTypes.includes("FAQPage") || /faq|häufig|fragen/u.test(headings),
    pricing: /preis|kosten|€|euro/u.test(headings) || /\d+(?:[.,]\d+)?\s?(?:€|euro)/u.test(text.toLocaleLowerCase("de")),
    tables: (html.match(/<table\b/gi) ?? []).length,
    lists: (html.match(/<(?:ul|ol)\b/gi) ?? []).length,
    videos: (html.match(/<video\b|youtube\.com\/embed|player\.vimeo/gi) ?? []).length,
    forms: (html.match(/<form\b/gi) ?? []).length,
    phoneLinks: (html.match(/href\s*=\s*["']tel:/gi) ?? []).length,
    reviews: metrics.schemaTypes.some((type) => /Review|AggregateRating/u.test(type)) || /bewertung|rezension|kundenstimme|sterne/u.test(lower),
    avgSentenceWords: sentences.length ? Math.round(words.length / sentences.length) : 0,
    mainWords: words.length,
    keywordInTitle: containsKeyword(metrics.title, keywordWords),
    keywordInH1: containsKeyword(metrics.headings.h1.join(" "), keywordWords),
    keywordInUrl: containsKeyword(decodeURIComponent(new URL(metrics.finalUrl).pathname).replace(/[-/]/gu, " "), keywordWords),
    keywordDensity: words.length && keywordWords.length ? Math.round((keywordHits / keywordWords.length / words.length) * 1_000) / 10 : 0,
  };
}

const BOILERPLATE = /<(script|style|noscript|nav|header|footer|aside|menu|dialog|svg|canvas|iframe|template)\b[\s\S]*?<\/\1>/gi;

/**
 * Lesbarer Hauptinhalt: <main>, wenn es den Großteil des Inhalts enthält, sonst der
 * ganze <body> – jeweils ohne Navigation, Kopf- und Fußbereich.
 */
export function mainContentText(html: string) {
  const toText = (fragment: string) =>
    decodeHtml(
      fragment
        .replace(BOILERPLATE, " ")
        .replace(/<!--[\s\S]*?-->/g, " ")
        .replace(/<\/(p|div|section|article|li|h[1-6]|tr|td|th|dd|dt|blockquote)>/gi, ". ")
        .replace(/<[^>]*>/g, " "),
    )
      .replace(/(\.\s*){2,}/gu, ". ")
      .trim();
  const body = toText(html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1] ?? html);
  const main = (html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i) ?? [])[1];
  const mainText = main ? toText(main) : "";
  return mainText.length >= body.length * 0.5 ? mainText : body;
}

/**
 * Vollständige Seitenanalyse für den Wettbewerbsvergleich:
 * Kennzahlen, lesbarer Hauptinhalt (für die Termanalyse) und Inhaltssignale.
 */
export async function analyzeSeoPageContent(rawUrl: string, keyword: string) {
  const { html, finalUrl, statusCode } = await fetchHtml(rawUrl);
  const metrics = metricsFromHtml(html, finalUrl, statusCode, rawUrl, [keyword]);
  const text = mainContentText(html);
  return { metrics, text, features: contentFeatures(html, text, metrics, keyword) };
}

export async function scrapeSeoPageText(rawUrl: string): Promise<{
  finalUrl: string;
  text: string;
}> {
  const { html, finalUrl } = await fetchHtml(rawUrl);
  const text = cleanArticleHtml(html);
  if (!text) {
    throw new Error(`${rawUrl} enthält keinen lesbaren Artikeltext`);
  }
  return { finalUrl, text };
}
