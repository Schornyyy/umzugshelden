import type { KeywordVolume } from "@/lib/dataForSeo";
import { bestPageForQuery } from "@/lib/seoAutopilotPlan";
import { keywordIntent } from "@/lib/seoIntent";
import type { CityServiceKey } from "@/types/city/CityServicePage";
import type { SeoCenterPage, SeoKeywordRow } from "@/types/seo/SeoCenter";
import type { SeoResearchRole, SeoResearchRow, SeoResearchStatus, SeoResearchTerm } from "@/types/seo/SeoKeywordResearch";

type TermDefinition = {
  term: string;
  label: string;
  serviceKey: CityServiceKey;
  role: SeoResearchRole;
  /** Erkennt die Familie in einer (normalisierten) Anfrage – spezifische Begriffe stehen vorn. */
  match: RegExp;
  /** Schreibweisen, die je Ort abgefragt werden. */
  grid: string[];
};

/**
 * Leistungen, die Umzugshelden anbietet, als Begriffs-Familien. Nur diese werden recherchiert –
 * keine Keywords für Leistungen, die es nicht gibt (z. B. Klaviertransport, Malerbetrieb).
 */
export const RESEARCH_TERMS: TermDefinition[] = [
  { term: "firmenumzug", label: "Firmenumzug", serviceKey: "umzugsservice", role: "own", match: /firmenumz|büroumz/u, grid: ["firmenumzug"] },
  { term: "seniorenumzug", label: "Seniorenumzug", serviceKey: "senior-umzug", role: "synonym", match: /senior/u, grid: ["seniorenumzug"] },
  { term: "möbeltaxi", label: "Möbeltaxi", serviceKey: "umzugsservice", role: "own", match: /möbeltaxi/u, grid: ["möbeltaxi"] },
  { term: "möbeltransport", label: "Möbeltransport", serviceKey: "umzugsservice", role: "own", match: /möbeltransport|möbelspedition/u, grid: ["möbeltransport"] },
  { term: "möbelmontage", label: "Möbelmontage", serviceKey: "moebel-service", role: "synonym", match: /möbel ?(montage|aufbau|abbau)|montageservice/u, grid: ["möbelmontage", "möbelaufbau"] },
  { term: "haushaltsauflösung", label: "Haushaltsauflösung", serviceKey: "entruempelung", role: "own", match: /haushaltsauflösung/u, grid: ["haushaltsauflösung"] },
  { term: "wohnungsauflösung", label: "Wohnungsauflösung", serviceKey: "entruempelung", role: "own", match: /wohnungsauflösung/u, grid: ["wohnungsauflösung"] },
  { term: "hausauflösung", label: "Hausauflösung", serviceKey: "entruempelung", role: "own", match: /hausauflösung/u, grid: ["hausauflösung"] },
  { term: "entrümpelung", label: "Entrümpelung", serviceKey: "entruempelung", role: "synonym", match: /entrümpel|räumung|messie/u, grid: ["entrümpelung", "entrümpelungsfirma"] },
  { term: "anstricharbeiten", label: "Anstricharbeiten", serviceKey: "anstricharbeiten", role: "synonym", match: /anstrich|maler|streich|renovier|tapezier|schönheitsrepar/u, grid: ["malerarbeiten", "anstricharbeiten", "wände streichen lassen"] },
  { term: "umzugshelfer", label: "Umzugshelfer", serviceKey: "umzugsservice", role: "synonym", match: /umzugshelfer|umzugshilfe|möbelpacker/u, grid: ["umzugshelfer"] },
  { term: "umzugsfirma", label: "Umzugsfirma / -unternehmen", serviceKey: "umzugsservice", role: "synonym", match: /umzugs(firma|firmen|unternehmen|service|spedition)|spedition/u, grid: ["umzugsfirma", "umzugsunternehmen", "umzugsservice"] },
  { term: "umzug", label: "Umzug", serviceKey: "umzugsservice", role: "synonym", match: /umz[uü]g|umzieh/u, grid: ["umzug"] },
];

export const normalizeKeyword = (value: string) =>
  value.toLocaleLowerCase("de-DE").replace(/ae/gu, "ä").replace(/oe/gu, "ö").replace(/ue/gu, "ü").replace(/\s+/gu, " ").trim();

export function termOf(query: string) {
  // Markenname („Umzugshelden“) ist keine Leistung
  const value = normalizeKeyword(query).replace(/umzugsheld\p{L}*/gu, " ");
  return RESEARCH_TERMS.find((definition) => definition.match.test(value)) ?? null;
}

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");

/** Ort aus dem Einsatzgebiet in der Anfrage (längster Name zuerst: „Bad Berleburg“ vor „Berleburg“). */
export function cityOf(query: string, cities: string[]) {
  const value = normalizeKeyword(query);
  return [...cities].sort((left, right) => right.length - left.length).find((city) => new RegExp(`(?:^|[^a-zäöüß])${escapeRegExp(normalizeKeyword(city))}(?:$|[^a-zäöüß])`, "u").test(value)) ?? null;
}

/** Orte des Einsatzgebiets: alle Städte mit eigener Stadtseite. */
export function researchCities(pages: Array<Pick<SeoCenterPage, "pageType" | "inSitemap" | "locationName">>) {
  return [...new Set(pages.filter((page) => page.pageType === "stadt" && page.inSitemap && page.locationName).map((page) => page.locationName))].sort();
}

/** Leistung × Ort: alle Schreibweisen je Ort. */
export function researchCandidates(cities: string[]) {
  return RESEARCH_TERMS.flatMap((definition) => definition.grid.flatMap((word) => cities.map((city) => ({ keyword: normalizeKeyword(`${word} ${city}`), term: definition.term, city }))));
}

/** Wörter, die neben Leistung und Ort in einer Keyword-Idee stehen dürfen (alles andere ist meist eine fremde Marke). */
const MODIFIER = /^(kosten|preis|preise|günstig|günstige|günstiger|firma|firmen|unternehmen|service|angebot|angebote|in|im|der|die|das|nähe|und|mit|für|privat|profi|professionell|schnell|kurzfristig|sofort|komplett|besenrein|wohnung|haus|keller|dachboden|garage|büro|kleinumzug|helfer|lassen|stundenlohn|pro|stunde|sauerland|siegerland|kreis|umgebung|bei|von|nach|zum|zur|entsorgung|wertanrechnung)$/u;

/**
 * Brauchbare Keyword-Idee? Kaufabsicht, bekannte Leistung, Ort aus dem Einsatzgebiet (bundesweite
 * Suchvolumen sagen nichts über unsere Region) und keine fremden Marken- oder Zusatzwörter.
 */
export function isUsableIdea(keyword: string, cities: string[]) {
  if (keywordIntent(keyword) !== "money" || !termOf(keyword)) return false;
  const city = cityOf(keyword, cities);
  if (!city) return false;
  const rest = normalizeKeyword(keyword).replace(normalizeKeyword(city), " ").split(" ").filter(Boolean);
  return rest.every((word) => MODIFIER.test(word) || RESEARCH_TERMS.some((definition) => definition.match.test(word)));
}

type PageLike = Pick<SeoCenterPage, "id" | "path" | "keyword" | "pageType" | "locationName" | "inSitemap" | "rank"> & { gsc?: { impressions: number } };

/**
 * Zuständige Seite: zuerst die Seite, deren Ziel-Keyword das Keyword am genauesten abdeckt; sonst die
 * Leistungsseite des Ortes (für Umzugs-Begriffe auch die Stadtseite, wenn sie stärker ist).
 */
export function pageForKeyword<T extends PageLike>(keyword: string, pages: T[], cities: string[]): { page: T; match: "exact" | "service" } | null {
  const active = pages.filter((page) => page.inSitemap && page.keyword && page.pageType !== "blog" && page.pageType !== "projekt");
  const city = cityOf(keyword, cities);
  // Ortsbezogene Keywords nur auf Seiten desselben Ortes, Keywords ohne Ort nur auf überregionalen Seiten
  const exact = bestPageForQuery(keyword, active.filter((page) => (city ? page.locationName === city : page.pageType === "static" || page.pageType === "home")));
  if (exact) return { page: exact, match: "exact" };
  const definition = termOf(keyword);
  if (!definition || !city) return null;
  const candidates = active.filter(
    (page) =>
      page.locationName === city &&
      ((page.pageType === "stadt-service" && page.path.endsWith(`/${definition.serviceKey}`)) ||
        (definition.serviceKey === "umzugsservice" && page.pageType === "stadt" && /umz/iu.test(page.keyword))),
  );
  const strongest = candidates.sort((left, right) => (right.gsc?.impressions ?? 0) - (left.gsc?.impressions ?? 0) || Number(right.pageType === "stadt-service") - Number(left.pageType === "stadt-service"))[0];
  return strongest ? { page: strongest, match: "service" } : null;
}

export function researchStatus(position: number | null, impressions: number, hasPage: boolean): SeoResearchStatus {
  if (position !== null && position <= 3) return "top";
  if (position !== null && position <= 10) return "visible";
  if (impressions > 0) return "weak";
  return hasPage ? "invisible" : "missing";
}

function trendOf(monthly: number[]) {
  if (monthly.length < 6) return null;
  const average = monthly.reduce((sum, value) => sum + value, 0) / monthly.length;
  if (!average) return null;
  const recent = monthly.slice(-3).reduce((sum, value) => sum + value, 0) / 3;
  return Math.round((recent / average - 1) * 100) / 100;
}

/**
 * Recherche-Zeilen aus Google-Ads-Daten, Search Console und Seiten. Behalten wird, was Nachfrage hat
 * (mind. 10 Suchen/Monat) oder schon Impressionen bringt.
 */
export function buildResearchRows(input: {
  keywords: Array<{ keyword: string; source: SeoResearchRow["source"] }>;
  volumes: KeywordVolume[];
  gscRows: SeoKeywordRow[];
  pages: PageLike[];
  cities: string[];
}): SeoResearchRow[] {
  const volumeOf = new Map(input.volumes.map((entry) => [normalizeKeyword(entry.keyword), entry]));
  const gscOf = new Map(input.gscRows.map((row) => [normalizeKeyword(row.query), row]));
  const seen = new Set<string>();
  return input.keywords.flatMap(({ keyword, source }) => {
    const key = normalizeKeyword(keyword);
    const definition = termOf(key);
    if (seen.has(key) || !definition) return [];
    seen.add(key);
    const city = cityOf(key, input.cities);
    // Ohne Ort ist das Google-Ads-Volumen bundesweit – für uns zählen dann nur echte Impressionen
    const volume = city ? volumeOf.get(key) : undefined;
    const gsc = gscOf.get(key);
    if ((volume?.volume ?? 0) < 10 && !gsc?.impressions) return [];
    const assigned = pageForKeyword(key, input.pages, input.cities);
    // Ohne Search-Console-Daten: Rank-Check der Seite, wenn genau ihr Ziel-Keyword gemeint ist
    const ownRank = assigned && normalizeKeyword(assigned.page.keyword) === key ? assigned.page.rank : null;
    const position = gsc?.impressions ? gsc.position : ownRank;
    const impressions = gsc?.impressions ?? 0;
    return [
      {
        keyword: key,
        term: definition.term,
        serviceKey: definition.serviceKey,
        city,
        volume: volume?.volume ?? null,
        cpc: volume?.cpc ?? null,
        competition: volume?.competition ?? null,
        trend: volume ? trendOf(volume.monthly) : null,
        ...(volume?.monthly.length ? { monthly: volume.monthly } : {}),
        impressions,
        clicks: gsc?.clicks ?? 0,
        position,
        pageId: assigned?.page.id ?? null,
        pagePath: assigned?.page.path ?? null,
        pageMatch: assigned?.match ?? null,
        status: researchStatus(position, impressions, Boolean(assigned)),
        source,
      },
    ];
  });
}

/** Seiten, die ein Thema wirklich abdecken (keine Ratgeber oder Referenzen). */
const MONEY_PAGE_TYPES = new Set<SeoCenterPage["pageType"]>(["stadt", "stadt-service", "seo-landing", "static"]);

/** Begriffs-Familien mit Gesamtnachfrage, eigenen Seiten und Sichtbarkeit. */
export function buildResearchTerms(rows: SeoResearchRow[], pages: Array<Pick<SeoCenterPage, "keyword" | "inSitemap" | "pageType">>): SeoResearchTerm[] {
  return RESEARCH_TERMS.map((definition) => {
    const own = rows.filter((row) => row.term === definition.term);
    const volume = own.reduce((sum, row) => sum + (row.volume ?? 0), 0);
    const priced = own.filter((row) => row.cpc !== null && row.volume);
    const pricedVolume = priced.reduce((sum, row) => sum + (row.volume ?? 0), 0);
    const byCity = new Map<string, number>();
    own.forEach((row) => row.city && byCity.set(row.city, (byCity.get(row.city) ?? 0) + (row.volume ?? 0)));
    return {
      term: definition.term,
      label: definition.label,
      serviceKey: definition.serviceKey,
      role: definition.role,
      volume,
      keywords: own.length,
      cpc: pricedVolume ? Math.round((priced.reduce((sum, row) => sum + (row.cpc ?? 0) * (row.volume ?? 0), 0) / pricedVolume) * 100) / 100 : null,
      dedicatedPages: pages.filter((page) => page.inSitemap && page.keyword && MONEY_PAGE_TYPES.has(page.pageType) && termOf(page.keyword)?.term === definition.term).length,
      visibleShare: volume ? own.filter((row) => row.status === "top" || row.status === "visible").reduce((sum, row) => sum + (row.volume ?? 0), 0) / volume : 0,
      topCities: [...byCity.entries()].filter(([, cityVolume]) => cityVolume > 0).sort((left, right) => right[1] - left[1]).slice(0, 5).map(([city, cityVolume]) => ({ city, volume: cityVolume })),
    };
  })
    .filter((term) => term.keywords > 0)
    .sort((left, right) => right.volume - left.volume);
}

/** Recherche-Keywords einer Seite (Nebenkeywords mit Suchvolumen für Analyse und Umbau). */
export function researchKeywordsOfPage(rows: SeoResearchRow[], pageId: string, limit = 15) {
  return rows
    .filter((row) => row.pageId === pageId && (row.volume ?? 0) >= 10)
    .sort((left, right) => (right.volume ?? 0) - (left.volume ?? 0))
    .slice(0, limit)
    .map((row) => ({ keyword: row.keyword, volume: row.volume, cpc: row.cpc, position: row.position, exact: row.pageMatch === "exact" }));
}
