import assert from "node:assert/strict";
import test from "node:test";
import { assignKeywords, budgetAllows, doubleCoverage, type Ranking } from "./seoKeywordAssignment";

const page = (id: string, path: string, keyword: string, pageType: "stadt-service" | "seo-landing", impressions = 0) => ({
  id, path, keyword, pageType, locationName: "Siegen", inSitemap: true, rank: null, gsc: { impressions },
});
const pages = [
  page("a", "/stadt/siegen/entruempelung", "Entrümpelung Siegen", "stadt-service", 100),
  page("b", "/landingpage/entruempelung/siegen", "entrümpelung siegen", "seo-landing", 5),
];
const ranking: Ranking = new Map([["entrümpelung siegen", [{ path: "/stadt/siegen/entruempelung", impressions: 80 }, { path: "/landingpage/entruempelung/siegen", impressions: 4 }]]]);
const assign = (keywords: string[], existing: Record<string, string> = {}) => assignKeywords({ keywords, existing, pages, cities: ["Siegen"], ranking });

test("jedes Keyword gehört genau einer Seite – der sichtbarsten", () => {
  const result = assign(["Entrümpelung Siegen", "entruempelung siegen", "haushaltsauflösung siegen"]);
  assert.equal(result["entrümpelung siegen"], "a");
  assert.equal(result["haushaltsauflösung siegen"], "a");
  assert.equal(Object.keys(result).length, 2);
});

test("bestehende Zuordnung bleibt, verschwundene Seiten werden neu vergeben", () => {
  assert.equal(assign(["entrümpelung siegen"], { "entrümpelung siegen": "b" })["entrümpelung siegen"], "b");
  assert.equal(assign(["entrümpelung siegen"], { "entrümpelung siegen": "weg" })["entrümpelung siegen"], "a");
});

test("Lücken bleiben ohne Seite, Doppelbelegungen werden gemeldet", () => {
  assert.deepEqual(assign(["klaviertransport siegen"]), {});
  assert.deepEqual(doubleCoverage(["Entrümpelung Siegen"], pages, ranking), [{ keyword: "entrümpelung siegen", paths: ["/landingpage/entruempelung/siegen", "/stadt/siegen/entruempelung"] }]);
});

test("Budgetgrenze greift", () => {
  assert.ok(budgetAllows(1, 2, 0.5));
  assert.ok(!budgetAllows(1.95, 2, 0.09));
  assert.ok(!budgetAllows(2, 2, 0));
  assert.ok(!budgetAllows(0, 0, 0.09));
});
