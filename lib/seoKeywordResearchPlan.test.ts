import assert from "node:assert/strict";
import test from "node:test";
import { buildResearchRows, buildResearchTerms, cityOf, isUsableIdea, pageForKeyword, researchCandidates, termOf } from "@/lib/seoKeywordResearchPlan";
import type { SeoKeywordRow } from "@/types/seo/SeoCenter";

const cities = ["Olpe", "Siegen", "Bad Berleburg"];
const page = (id: string, path: string, keyword: string, pageType: string, locationName: string, impressions = 0) => ({
  id,
  path,
  keyword,
  pageType: pageType as "stadt",
  locationName,
  inSitemap: true,
  rank: null,
  gsc: { impressions },
});
const pages = [
  page("siegen", "/stadt/siegen", "Umzug und Entrümpelung Siegen", "stadt", "Siegen", 4),
  page("siegen-entr", "/stadt/siegen/entruempelung", "Entrümpelung Siegen", "stadt-service", "Siegen"),
  page("siegen-umzug", "/stadt/siegen/umzugsservice", "Umzugsunternehmen Siegen", "stadt-service", "Siegen", 5),
  page("olpe", "/stadt/olpe", "Umzugsunternehmen Olpe", "stadt", "Olpe", 42),
  page("olpe-umzug", "/stadt/olpe/umzugsservice", "Umzugshelfer Olpe", "stadt-service", "Olpe"),
  page("olpe-entr", "/stadt/olpe/entruempelung", "Entrümpelung Olpe", "stadt-service", "Olpe"),
  page("entr", "/entrümpelung", "Entrümpelung Sauerland", "static", "Olpe"),
];

test("Begriffe und Orte werden erkannt", () => {
  assert.equal(termOf("Haushaltsauflösung Siegen")?.term, "haushaltsauflösung");
  assert.equal(termOf("seniorenumzug olpe")?.term, "seniorenumzug");
  assert.equal(termOf("umzuege olpe")?.term, "umzug");
  assert.equal(termOf("wände streichen lassen olpe")?.serviceKey, "anstricharbeiten");
  assert.equal(termOf("klaviertransport olpe"), null);
  assert.equal(termOf("Umzugshelden"), null);
  assert.equal(termOf("umzugshelden entrümpelung")?.term, "entrümpelung");
  assert.equal(cityOf("entrümpelung bad berleburg", cities), "Bad Berleburg");
  assert.equal(cityOf("entrümpelung in der nähe", cities), null);
  assert.equal(researchCandidates(cities).length, 19 * cities.length);
});

test("Keyword-Ideen ohne fremde Marken und nur mit Kaufabsicht", () => {
  assert.ok(isUsableIdea("entrümpelung siegen kosten", cities));
  assert.ok(isUsableIdea("haushaltsauflösung entrümpelung siegen", cities));
  assert.ok(!isUsableIdea("traum entrümpelung siegen", cities));
  assert.ok(!isUsableIdea("sperrmüll anmelden siegen", cities));
  // Ohne Ort aus dem Einsatzgebiet ist das Volumen bundesweit
  assert.ok(!isUsableIdea("entrümpelung kosten", cities));
  assert.ok(!isUsableIdea("entrümpelungwien", cities));
});

test("Zuordnung: genaueste Seite, sonst Leistungsseite des Ortes", () => {
  assert.equal(pageForKeyword("entrümpelung siegen", pages, cities)?.page.id, "siegen-entr");
  assert.deepEqual(pageForKeyword("haushaltsauflösung siegen", pages, cities), { page: pages[1], match: "service" });
  // Umzugs-Synonym: die stärkere Seite des Ortes (Stadtseite mit 42 Impressionen)
  assert.equal(pageForKeyword("umzugsfirma olpe", pages, cities)?.page.id, "olpe");
  assert.equal(pageForKeyword("entrümpelung in der nähe", pages, cities)?.page.id, "entr");
});

test("Recherche-Zeilen und Begriffs-Familien", () => {
  const gscRows = [{ query: "entrümpelung siegen", impressions: 40, clicks: 1, position: 14.2 } as SeoKeywordRow];
  const rows = buildResearchRows({
    keywords: [
      { keyword: "entrümpelung siegen", source: "grid" },
      { keyword: "haushaltsauflösung siegen", source: "grid" },
      { keyword: "möbeltaxi siegen", source: "grid" },
      { keyword: "umzug olpe", source: "grid" },
    ],
    volumes: [
      { keyword: "entrümpelung siegen", volume: 320, cpc: 4.65, competition: "MEDIUM", monthly: [300, 300, 300, 300, 300, 300, 300, 300, 300, 400, 400, 400] },
      { keyword: "haushaltsauflösung siegen", volume: 70, cpc: 7.91, competition: "HIGH", monthly: [] },
      { keyword: "möbeltaxi siegen", volume: 10, cpc: 2.27, competition: "HIGH", monthly: [] },
      { keyword: "umzug olpe", volume: null, cpc: null, competition: null, monthly: [] },
    ],
    gscRows,
    pages,
    cities,
  });
  assert.deepEqual(rows.map((row) => row.keyword), ["entrümpelung siegen", "haushaltsauflösung siegen", "möbeltaxi siegen"]);
  assert.equal(rows[0].status, "weak");
  assert.equal(rows[0].trend, 0.23);
  assert.equal(rows[1].status, "invisible");
  assert.equal(rows[1].pageMatch, "service");
  assert.equal(rows[2].pageId, "siegen-umzug");
  const terms = buildResearchTerms(rows, pages);
  assert.equal(terms[0].term, "entrümpelung");
  assert.equal(terms[0].dedicatedPages, 4);
  assert.equal(terms.find((term) => term.term === "haushaltsauflösung")?.dedicatedPages, 0);
});
