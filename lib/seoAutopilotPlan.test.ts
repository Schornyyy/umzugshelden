import assert from "node:assert/strict";
import test from "node:test";
import { findCannibalization, findContentGaps, findImprovements, keywordCovers, type QueryPageRow } from "./seoAutopilotPlan";

const site = "https://www.umzugshelden.io";
const row = (query: string, path: string, impressions: number, position: number, clicks = 0): QueryPageRow => ({ keys: [query, `${site}${path}`], impressions, position, clicks });
const page = (id: string, path: string, keyword: string, rank: number | null = null, editable = true) => ({ id, path, keyword, rank, editable, inSitemap: true });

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
    ],
    pages,
  );
  assert.equal(groups.length, 1);
  assert.equal(groups[0].query, "entrümpelung olpe");
  assert.deepEqual(groups[0].pages.map((entry) => entry.pageId), ["a", "b"]);
});

test("improvements: editable pages on position 4–20 first, then DataForSEO quick wins", () => {
  const candidates = findImprovements(
    [row("sperrmüll anmelden", "/blog/sperrmuell-siegen", 28, 7.4), row("entrümpelung olpe", "/entrümpelung", 40, 8)],
    pages,
    10,
  );
  assert.deepEqual(candidates.map((candidate) => candidate.pageId), ["d", "c"]);
});

test("content gaps skip queries an existing page already targets", () => {
  assert.equal(keywordCovers("Entrümpelung Olpe", "entrümpelung in olpe"), true);
  const gaps = findContentGaps(
    [row("wertstoffhof lennestadt", "/blog/sperrmuell-siegen", 31, 18.8), row("entrümpelung in olpe", "/stadt/olpe", 30, 20)],
    pages,
  );
  assert.deepEqual(gaps.map((gap) => gap.query), ["wertstoffhof lennestadt"]);
});
