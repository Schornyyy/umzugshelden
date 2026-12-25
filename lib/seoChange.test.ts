import assert from "node:assert/strict";
import test from "node:test";
import { compareSeries, dropStart, windowOfDays, windowSinceChange, MIN_IMPRESSIONS } from "./seoChange";
import { addDays, firstProvisionalDay, isProvisional, lastFullDay, makeDay, mergeDay, monthsBetween, replaceDays, totalsBetween, type DaySeries } from "./seoGscData";
import { confirmedChanges, diffSerp, type SerpSnapshot } from "./seoSerpDiff";
import { todayTasks, type PageTask } from "./seoTasks";
import { normalizePagePath } from "./contentPages";

const window = windowOfDays(7, "2026-12-19");
const data = (previous: [number, number, number], current: [number, number, number]): DaySeries => ({
  [window.previousTo]: makeDay(previous[0], previous[1], previous[2]),
  [window.to]: makeDay(current[0], current[1], current[2]),
});

test("Zeiträume sind gleich lang und grenzen aneinander", () => {
  assert.deepEqual(window, { from: "2026-12-13", to: "2026-12-19", previousFrom: "2026-12-06", previousTo: "2026-12-12" });
});

test("Platz: Mindestabstand 2 in den Top 10, 5 dahinter", () => {
  assert.equal(compareSeries(data([1, 100, 4], [1, 100, 5.9]), window).position, "stabil");
  assert.equal(compareSeries(data([1, 100, 4], [1, 100, 6]), window).position, "gefallen");
  assert.equal(compareSeries(data([1, 100, 18], [1, 100, 14]), window).position, "stabil");
  assert.equal(compareSeries(data([1, 100, 18], [1, 100, 12]), window).position, "gestiegen");
});

test("zu wenige Impressionen werden nicht bewertet", () => {
  const result = compareSeries(data([0, MIN_IMPRESSIONS - 1, 4], [0, MIN_IMPRESSIONS - 1, 20]), window);
  assert.equal(result.position, null);
  assert.equal(result.verdict, "zu wenig Daten");
});

test("neu sichtbar und verschwunden", () => {
  assert.equal(compareSeries({ [window.to]: makeDay(0, 20, 8) }, window).verdict, "neu");
  assert.equal(compareSeries({ [window.previousTo]: makeDay(0, 20, 8) }, window).verdict, "verschwunden");
});

test("Kennzahlen getrennt: Impressionen fallen bei gleichem Platz", () => {
  const result = compareSeries(data([4, 100, 6], [2, 50, 6]), window);
  assert.equal(result.position, "stabil");
  assert.equal(result.impressions, "gefallen");
  assert.equal(result.verdict, "gefallen");
});

test("seit der Änderung: gleich lange Zeiträume ab dem Lesetag, erst nach 3 Tagen", () => {
  assert.equal(windowSinceChange("2026-12-17", "2026-12-19"), null);
  assert.deepEqual(windowSinceChange("2026-12-12", "2026-12-19"), { from: "2026-12-13", to: "2026-12-19", previousFrom: "2026-12-05", previousTo: "2026-12-11" });
});

test("Beginn des Rückgangs", () => {
  const series: DaySeries = {};
  for (let date = window.previousFrom; date <= window.to; date = addDays(date, 1)) series[date] = makeDay(0, 10, date >= "2026-12-15" ? 12 : 4);
  assert.equal(dropStart(series, window), "2026-12-15");
});

test("vorläufige Tage: die letzten 4", () => {
  const now = Date.parse("2026-12-24T12:00:00Z");
  assert.equal(firstProvisionalDay(now), "2026-12-20");
  assert.equal(lastFullDay(now), "2026-12-19");
  assert.ok(isProvisional("2026-12-20", now) && !isProvisional("2026-12-19", now));
});

test("Archiv: Tage ersetzen, URL-Varianten gewichtet zusammenführen", () => {
  const merged = replaceDays({ "2026-12-01": makeDay(1, 10, 4), "2026-12-20": makeDay(1, 10, 4) }, { "2026-12-21": makeDay(2, 20, 5) }, "2026-12-20", "2026-12-23");
  assert.deepEqual(Object.keys(merged), ["2026-12-01", "2026-12-21"]);
  assert.deepEqual(mergeDay(makeDay(1, 10, 2), makeDay(1, 30, 6)), makeDay(2, 40, 5));
  assert.equal(totalsBetween(merged, "2026-12-01", "2026-12-31").position, 4.7);
  assert.deepEqual(monthsBetween("2026-11-30", "2027-01-02"), ["2026-11", "2026-12", "2027-01"]);
  assert.equal(normalizePagePath("https://www.umzugshelden.io/entruempelung/?a=1"), "/entrümpelung");
  assert.equal(normalizePagePath("https://umzugshelden.io/entr%C3%BCmpelung"), "/entrümpelung");
});

test("Top 5: neue Domain, Aufstieg, Kartenblock", () => {
  const entry = (rank: number, domain: string) => ({ rank, domain, url: "", title: "", portal: false });
  const before: SerpSnapshot = { at: 1, keyword: "k", ownRank: 3, top: [entry(1, "a.de"), entry(4, "b.de")], features: [] };
  const after: SerpSnapshot = { at: 2, keyword: "k", ownRank: 4, top: [entry(1, "neu.de"), entry(2, "b.de"), entry(3, "a.de")], features: ["local_pack"] };
  const changes = diffSerp(before, after, "umzugshelden.io");
  assert.deepEqual(changes.map((change) => change.kind), ["neu", "aufgestiegen", "abgestiegen", "block-neu"]);
  assert.equal(changes[0].aboveUs, true);
  assert.deepEqual(diffSerp(before, { ...after, keyword: "anderes" }, "umzugshelden.io"), []);
});

test("Top 5: erst zweimal gesehen zählt, einmaliges Flackern nicht", () => {
  const snapshot = (at: number, domains: string[], features: string[] = []): SerpSnapshot => ({ at, keyword: "k", ownRank: 5, top: domains.map((domain, index) => ({ rank: index + 1, domain, url: "", title: "", portal: false })), features });
  const history = [snapshot(1, ["a.de"]), snapshot(2, ["a.de", "flackert.de"]), snapshot(3, ["a.de", "neu.de"], ["local_pack"]), snapshot(4, ["neu.de", "a.de"], ["local_pack"])];
  assert.deepEqual(confirmedChanges(history, 2, "umzugshelden.io"), []);
  const changes = confirmedChanges(history, 3, "umzugshelden.io");
  assert.deepEqual(changes.map((change) => [change.kind, change.domain ?? change.feature, change.at]), [["neu", "neu.de", 3], ["block-neu", "Kartenblock", 3]]);
});

test("Heute wichtig: höchstens 5, nach Wirkung, ohne Erledigtes", () => {
  const task = (impact: number, kind: PageTask["kind"] = "titel"): PageTask => ({ kind, title: "", reason: "", impact });
  const rows = Array.from({ length: 8 }, (_, index) => ({ pageId: `p${index}`, task: task(index) }));
  rows.push({ pageId: "w", task: task(99, "warten") });
  const top = todayTasks(rows, { p7: { kind: "titel", status: "erledigt", at: 0, until: 10 } }, 5);
  assert.deepEqual(top.map((row) => row.pageId), ["p6", "p5", "p4", "p3", "p2"]);
});
