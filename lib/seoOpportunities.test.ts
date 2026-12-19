import assert from "node:assert/strict";
import test from "node:test";
import { buildSeoOpportunities, clickGain, expectedCtr } from "@/lib/seoOpportunities";
import type { SeoCenterPage, SeoKeywordRow } from "@/types/seo/SeoCenter";
import type { SeoKeywordResearch } from "@/types/seo/SeoKeywordResearch";

const page = (id: string, path: string, keyword: string, pageType: SeoCenterPage["pageType"], locationName: string, extra: Partial<SeoCenterPage> = {}) =>
  ({ id, path, keyword, pageType, locationName, inSitemap: true, editable: true, rank: null, score: 72, gsc: { impressions: 0, clicks: 0, ctr: 0, position: null, updatedAt: 0 }, ...extra }) as SeoCenterPage;

const keywordRow = (query: string, values: Partial<SeoKeywordRow>): SeoKeywordRow => ({
  query,
  clicks: 0,
  impressions: 0,
  ctr: 0,
  position: null,
  previousClicks: 0,
  previousImpressions: 0,
  previousPosition: null,
  path: null,
  pageCount: 1,
  targetPageId: null,
  brand: false,
  intent: "money",
  local: true,
  ...values,
});

test("Klickrate und Zugewinn", () => {
  assert.equal(expectedCtr(1), 0.28);
  assert.equal(expectedCtr(15), 0.01);
  assert.equal(expectedCtr(null), 0);
  assert.equal(Math.round(clickGain(100, 12) * 10) / 10, 10);
  assert.equal(clickGain(100, 2), 0);
});

test("Chancen je Seite, neue Themen und Lücken", () => {
  const pages = [
    page("siegen-entr", "/stadt/siegen/entruempelung", "Entrümpelung Siegen", "stadt-service", "Siegen"),
    page("olpe-entr", "/stadt/olpe/entruempelung", "Entrümpelung Olpe", "stadt-service", "Olpe", { score: 58 }),
    page("home", "/", "Umzugshelden", "home", "Olpe", { editable: false }),
    page("blog", "/blog/a", "Sperrmüll Olpe", "blog", "Olpe"),
  ];
  const research: SeoKeywordResearch = {
    generatedAt: 0,
    version: 1,
    checked: 3,
    cost: 0,
    rows: [
      { keyword: "entrümpelung siegen", term: "entrümpelung", serviceKey: "entruempelung", city: "Siegen", volume: 320, cpc: 4.65, competition: "MEDIUM", trend: null, impressions: 0, clicks: 0, position: null, pageId: "siegen-entr", pagePath: "/stadt/siegen/entruempelung", pageMatch: "exact", status: "invisible", source: "grid" },
      { keyword: "haushaltsauflösung siegen", term: "haushaltsauflösung", serviceKey: "entruempelung", city: "Siegen", volume: 70, cpc: 7.91, competition: "HIGH", trend: null, impressions: 0, clicks: 0, position: null, pageId: "siegen-entr", pagePath: "/stadt/siegen/entruempelung", pageMatch: "service", status: "invisible", source: "grid" },
    ],
    terms: [
      { term: "entrümpelung", label: "Entrümpelung", serviceKey: "entruempelung", role: "synonym", volume: 320, keywords: 1, cpc: 4.65, dedicatedPages: 2, visibleShare: 0, topCities: [{ city: "Siegen", volume: 320 }] },
      { term: "haushaltsauflösung", label: "Haushaltsauflösung", serviceKey: "entruempelung", role: "own", volume: 70, keywords: 1, cpc: 7.91, dedicatedPages: 0, visibleShare: 0, topCities: [{ city: "Siegen", volume: 70 }] },
    ],
  };
  const keywordRows = [
    keywordRow("entrümpelung olpe", { impressions: 54, position: 20.6, previousPosition: 14, targetPageId: "olpe-entr", path: "/stadt/olpe/entruempelung" }),
    keywordRow("umzug datteln", { impressions: 3, position: 80, local: true }),
  ];
  const summary = buildSeoOpportunities({ pages, keywordRows, research, cities: ["Olpe", "Siegen"] });
  const byId = new Map(summary.opportunities.map((entry) => [entry.id, entry]));

  const siegen = byId.get("page:siegen-entr")!;
  assert.equal(siegen.kind, "demand");
  // Haushaltsauflösung hat keine eigenen Seiten → eigenes Thema, nicht Nebenkeyword der Leistungsseite
  assert.deepEqual(siegen.evidence.map((entry) => entry.keyword), ["entrümpelung siegen"]);
  assert.equal(siegen.potentialClicks, 35.2);
  assert.equal(siegen.valueEur, 164);
  assert.deepEqual(siegen.action, { type: "improve", pageIds: ["siegen-entr"] });

  const olpe = byId.get("page:olpe-entr")!;
  assert.equal(olpe.kind, "lost");
  assert.ok(olpe.reasons.some((reason) => reason.kind === "weak"));

  const topic = byId.get("topic:haushaltsauflösung")!;
  assert.deepEqual(topic.action, { type: "landing", keyword: "Haushaltsauflösung", serviceKey: "entruempelung" });

  // „umzug datteln“: Ort außerhalb des Einsatzgebiets ohne Seite → Lücke (nur, wenn lokal erkannt)
  assert.equal(byId.get("gap")?.evidence[0].keyword, "umzug datteln");
  assert.equal(summary.opportunities[0].id, "page:siegen-entr");
});
