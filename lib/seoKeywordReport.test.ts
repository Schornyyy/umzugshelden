import assert from "node:assert/strict";
import test from "node:test";
import { buildKeywordReport, matchesKeywordFilter } from "@/lib/seoKeywordReport";

const row = (query: string, url: string, impressions: number, position: number, clicks = 0) => ({ keys: [query, url], impressions, position, clicks, ctr: 0 });
const site = "https://www.umzugshelden.io";

test("buildKeywordReport vergleicht Zeiträume und erkennt Seiten", () => {
  const rows = buildKeywordReport(
    [row("umzug olpe", `${site}/stadt/olpe`, 40, 6, 2), row("umzug olpe", `${site}/`, 10, 9), row("sperrmüll siegen", `${site}/blog/a`, 20, 12)],
    [row("umzug olpe", `${site}/stadt/olpe`, 30, 9), row("entrümpelung wenden", `${site}/stadt/wenden`, 8, 15)],
    [{ id: "p1", keyword: "Umzug Olpe", inSitemap: true }],
  );
  const olpe = rows.find((entry) => entry.query === "umzug olpe")!;
  assert.equal(olpe.impressions, 50);
  assert.equal(olpe.position, 6.6);
  assert.equal(olpe.previousPosition, 9);
  assert.equal(olpe.path, "/stadt/olpe");
  assert.equal(olpe.pageCount, 2);
  assert.equal(olpe.targetPageId, "p1");
  assert.ok(matchesKeywordFilter(olpe, "chances"));
  assert.ok(matchesKeywordFilter(olpe, "winners"));
  assert.ok(matchesKeywordFilter(olpe, "cannibal"));

  const lost = rows.find((entry) => entry.query === "entrümpelung wenden")!;
  assert.ok(matchesKeywordFilter(lost, "lost"));
  const fresh = rows.find((entry) => entry.query === "sperrmüll siegen")!;
  assert.ok(matchesKeywordFilter(fresh, "new"));
  assert.equal(fresh.intent, "info");
  assert.ok(matchesKeywordFilter(fresh, "noPage"));
  assert.equal(olpe.intent, "money");
  assert.equal(olpe.local, true);
});
