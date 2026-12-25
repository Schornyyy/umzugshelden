import assert from "node:assert/strict";
import test from "node:test";
import { isoWeek, makeDay, mondayOf } from "./seoGscData";
import { buildWeeks, compareKeyword, competitorVisibility, ctrAt, distributionBucket, estimatedWeight, keywordWeek, snapshotBefore, weekCells } from "./seoInsights";
import type { SerpSnapshot } from "./seoSerpDiff";
import type { InsightKeyword } from "@/types/seo/SeoInsights";

const at = (date: string) => Date.parse(`${date}T10:00:00Z`);
const keyword = (weeks: InsightKeyword["weeks"], weight = 100): InsightKeyword => ({ keyword: "umzug olpe", money: true, volume: weight, weight, cpc: null, weeks, urls: [], serpPageId: null, researchOnly: false });

test("Kalenderwochen nach ISO 8601, auch über den Jahreswechsel", () => {
  assert.equal(mondayOf("2026-12-24"), "2026-12-21");
  assert.deepEqual(isoWeek("2026-12-14"), { year: 2026, week: 51 });
  assert.deepEqual(isoWeek("2027-01-01"), { year: 2026, week: 53 });
  assert.deepEqual(isoWeek("2027-01-04"), { year: 2027, week: 1 });
});

test("nur vollständige Wochen; Wochen mit nachgetragenen Tagen sind vorläufig", () => {
  const weeks = buildWeeks("2026-07-29", "2026-08-20", "2026-08-15");
  assert.deepEqual(weeks.map((week) => [week.label, week.from, week.to, week.provisional]), [
    ["KW 32", "2026-08-03", "2026-08-09", false],
    ["KW 33", "2026-08-10", "2026-08-16", true],
  ]);
});

test("Wochenwerte summieren Klicks und gewichten die Position nach Impressionen", () => {
  const weeks = buildWeeks("2026-08-03", "2026-08-16", "2026-09-01");
  const cells = weekCells({ "2026-08-03": makeDay(1, 10, 4), "2026-08-05": makeDay(0, 30, 8), "2026-08-12": makeDay(2, 5, 2) }, weeks);
  assert.deepEqual(cells, [[1, 40, 7], [2, 5, 2]]);
  assert.deepEqual(weekCells({}, weeks), [null, null]);
  assert.equal(estimatedWeight(cells), 97.5);
});

test("Klickrate je Platz, dazwischen linear", () => {
  assert.equal(ctrAt(1), 0.28);
  assert.equal(Math.round(ctrAt(1.5) * 1000) / 1000, 0.22);
  assert.equal(ctrAt(null), 0);
  assert.equal(ctrAt(60), 0);
  assert.ok(ctrAt(11) < ctrAt(10));
  assert.equal(distributionBucket(3.4), 0);
  assert.equal(distributionBucket(3.6), 1);
  assert.equal(distributionBucket(75), 4);
});

test("Sichtbarkeit und Verteilung einer Woche", () => {
  const week = keywordWeek([keyword([[5, 50, 1]]), keyword([[0, 10, 15]], 50), keyword([null])], 0);
  assert.equal(week.keywords, 2);
  assert.deepEqual(week.distribution, [1, 0, 1, 0, 0]);
  assert.equal(week.visibility, Math.round((100 * 0.28 + 50 * ctrAt(15)) * 10) / 10);
});

test("Vergleich zweier Wochen: besser, schlechter, neu, verloren", () => {
  assert.equal(compareKeyword(keyword([[0, 10, 8], [1, 10, 4]]), 1, 0).status, "besser");
  assert.equal(compareKeyword(keyword([[0, 10, 8], [1, 10, 4]]), 1, 0).change, 4);
  assert.equal(compareKeyword(keyword([[0, 10, 4], [1, 10, 8]]), 1, 0).status, "schlechter");
  assert.equal(compareKeyword(keyword([[0, 10, 4], [1, 10, 4.5]]), 1, 0).status, "gleich");
  assert.equal(compareKeyword(keyword([null, [1, 10, 4]]), 1, 0).status, "neu");
  assert.equal(compareKeyword(keyword([[1, 10, 4], null]), 1, 0).status, "verloren");
  assert.ok(compareKeyword(keyword([[0, 10, 8], [1, 10, 4]]), 1, 0).visibilityChange > 0);
});

const snapshot = (date: string, keywordText: string, top: Array<[number, string]>, ownRank: number | null = null): SerpSnapshot => ({
  at: at(date),
  keyword: keywordText,
  ownRank,
  top: top.map(([rank, domain]) => ({ rank, domain, url: `https://${domain}/`, title: domain, portal: domain === "portal.de" })),
  features: [],
});

test("Konkurrenz-Sichtbarkeit je Woche aus den Top 5, eigene Domain immer dabei", () => {
  const weeks = buildWeeks("2026-11-30", "2026-12-13", "2027-01-01");
  const series = [
    { pageId: "a", keyword: "umzug olpe", weight: 100, snapshots: [snapshot("2026-12-02", "umzug olpe", [[1, "rivale.de"], [2, "portal.de"], [7, "weit.de"]]), snapshot("2026-12-09", "umzug olpe", [[1, "portal.de"], [3, "rivale.de"]])] },
    { pageId: "b", keyword: "umzug wenden", weight: 50, snapshots: [snapshot("2026-12-10", "umzug wenden", [[2, "rivale.de"]])] },
  ];
  const { serpFrom, competitors } = competitorVisibility(series, weeks, "umzugshelden.io");
  assert.equal(serpFrom, 0);
  const rivale = competitors.find((entry) => entry.domain === "rivale.de")!;
  assert.deepEqual(rivale.visibility, [28, Math.round((100 * 0.11 + 50 * 0.16) * 10) / 10]);
  assert.deepEqual(rivale.keywords, [1, 2]);
  assert.equal(competitors.some((entry) => entry.domain === "weit.de"), false, "Platz 7 zählt nicht");
  const own = competitors.find((entry) => entry.own)!;
  assert.deepEqual(own.visibility, [0, 0]);
  assert.deepEqual(rivale.ranks.map((entry) => [entry.keyword, entry.rank]), [["umzug wenden", 2], ["umzug olpe", 3]]);
});

test("Vergleichsabfrage etwa eine Woche vorher", () => {
  const list = [{ at: at("2026-12-01") }, { at: at("2026-12-07") }, { at: at("2026-12-12") }, { at: at("2026-12-14") }];
  assert.equal(snapshotBefore(list, at("2026-12-14"))?.at, at("2026-12-07"));
  assert.equal(snapshotBefore([{ at: at("2026-12-12") }], at("2026-12-14")), null);
});
