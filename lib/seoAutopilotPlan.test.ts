import assert from "node:assert/strict";
import test from "node:test";
import { findCannibalization, findContentGaps, findImprovements, keywordCovers, type QueryPageRow } from "./seoAutopilotPlan";

const site = "https://www.umzugshelden.io";
const row = (query: string, path: string, impressions: number, position: number, clicks = 0): QueryPageRow => ({ keys: [query, `${site}${path}`], impressions, position, clicks });
const page = (id: string, path: string, keyword: string, rank: number | null = null, editable = true, pageType: "stadt" | "stadt-service" | "static" | "blog" = path.startsWith("/blog") ? "blog" : path.split("/").length > 3 ? "stadt-service" : path.startsWith("/stadt") ? "stadt" : "static") => ({ id, path, keyword, rank, editable, inSitemap: true, pageType });

const pages = [
  page("a", "/stadt/olpe/entruempelung", "Entrümpelung Olpe"),
  page("b", "/entrümpelung", "Entrümpelung", null, false),
  page("c", "/stadt/olpe", "Umzug und Entrümpelung Olpe", 6),
  page("d", "/blog/sperrmuell-siegen", "Sperrmüll Siegen"),
];

test("cannibalization needs several pages with a real share and ignores brand searches", () => {
  const groups = findCannibalization(
    [
      row("entrümpelung olpe", "/stadt/olpe/entruempelung", 13, 18.3),
      row("entrümpelung olpe", "/entrümpelung", 12, 26.8),
      row("entrümpelung olpe", "/", 1, 1),
      row("umzugshelden", "/", 66, 5.9),
      row("umzugshelden", "/impressum", 14, 9.9),
      // Informationssuche: Überschneidung kostet kein Geschäft
      row("sperrmüll anmelden", "/blog/sperrmuell-siegen", 20, 6),
      row("sperrmüll anmelden", "/stadt/olpe", 15, 9),
    ],
    pages,
  );
  assert.equal(groups.length, 1);
  assert.equal(groups[0].query, "entrümpelung olpe");
  assert.deepEqual(groups[0].pages.map((entry) => entry.pageId), ["a", "b"]);
});

test("improvements: Money Pages zuerst, Ratgeber danach", () => {
  const candidates = findImprovements(
    [row("sperrmüll anmelden", "/blog/sperrmuell-siegen", 28, 7.4), row("entrümpelung olpe", "/entrümpelung", 40, 8)],
    pages,
    10,
  );
  assert.deepEqual(candidates.map((candidate) => candidate.pageId), ["c", "d"]);
});

test("content gaps: nur Kaufabsicht im Einsatzgebiet ohne passende Seite", () => {
  assert.equal(keywordCovers("Entrümpelung Olpe", "entrümpelung in olpe"), true);
  const gaps = findContentGaps(
    [
      row("wertstoffhof lennestadt", "/blog/sperrmuell-siegen", 31, 18.8),
      row("entrümpelung in olpe", "/stadt/olpe", 30, 20),
      row("haushaltsauflösung drolshagen", "/stadt/olpe", 8, 25),
      row("entrümpelung kleve", "/stadt/olpe", 12, 50),
    ],
    pages,
  );
  assert.deepEqual(gaps.map((gap) => gap.query), ["haushaltsauflösung drolshagen"]);
});
