import assert from "node:assert/strict";
import test from "node:test";
import { findCauses, type CauseInput } from "./seoCauses";
import { compareSeries, dropStart, windowOfDays } from "./seoChange";
import { addDays, makeDay, type DaySeries } from "./seoGscData";
import { nextTask } from "./seoTasks";

/** Tageswerte von `from` bis `to`: Platz und Impressionen je Tag (als Funktion des Datums). */
function series(from: string, to: string, day: (date: string) => { position: number; impressions?: number; clicks?: number }): DaySeries {
  const result: DaySeries = {};
  for (let date = from; date <= to; date = addDays(date, 1)) {
    const { position, impressions = 10, clicks = 1 } = day(date);
    result[date] = makeDay(clicks, impressions, position);
  }
  return result;
}

const END = "2026-12-19";
const window = windowOfDays(28, END);
const index = { indexed: true, coverage: "Gesendet und indexiert", checkedAt: "2026-12-20", canonicalOther: null };
const steady = series(window.previousFrom, END, () => ({ position: 5 }));

function input(data: DaySeries, overrides: Partial<CauseInput> = {}): CauseInput {
  return {
    comparison: compareSeries(data, window),
    dropStart: dropStart(data, window),
    changes: [],
    index,
    crawls: [],
    site: { current: 1000, previous: 1000 },
    demandRatio: null,
    competitors: [],
    serpFeatures: [],
    googleUpdates: [],
    cannibal: [],
    ...overrides,
  };
}

const task = (causes: ReturnType<typeof findCauses>) =>
  nextTask({ url: "https://example.de/x", keyword: "Entrümpelung Siegen", causes, position: 9, impressions: 200, ctr: 0.02, volume: 300, mapPack: false, today: "2026-12-20" });

const fallsFrom13 = series(window.previousFrom, END, (date) => ({ position: date >= "2026-12-13" ? 14 : 4 }));

test("Änderung am 5., gelesen am 12., Fall ab dem 13. → wahrscheinlich eigene Änderung, prüfen/zurücksetzen", () => {
  const result = findCauses(input(fallsFrom13, { changes: [{ date: "2026-12-05", summary: "Titel geändert", trigger: "admin", versionId: "v1" }], crawls: ["2026-12-12"] }));
  assert.equal(result.causes[0].kind, "eigene-aenderung");
  assert.equal(result.causes[0].confidence, "wahrscheinlich");
  assert.match(result.causes[0].text, /05\.12\.2026/u);
  const next = task(result);
  assert.equal(next.kind, "zuruecksetzen");
  assert.equal(next.versionId, "v1");
});

test("Fall beginnt schon vor dem Lesen → nicht der eigenen Änderung zugeschrieben", () => {
  const early = series(window.previousFrom, END, (date) => ({ position: date >= "2026-12-01" ? 14 : 4 }));
  const result = findCauses(input(early, { changes: [{ date: "2026-12-05", summary: "Titel", trigger: "admin" }], crawls: ["2026-12-12"] }));
  assert.ok(!result.causes.some((cause) => cause.kind === "eigene-aenderung"));
  assert.equal(result.status, "unklar");
  assert.match(result.note, /Ursache unklar/u);
});

test("Änderung noch nicht gelesen → Wirkung noch offen, keine Bewertung", () => {
  const result = findCauses(input(fallsFrom13, {
    changes: [{ date: "2026-12-10", summary: "Inhalt", trigger: "money-loop" }],
    crawls: ["2026-12-01"],
    competitors: [{ domain: "andere.de", rank: 1, date: "2026-12-14", isNew: true, portal: false }],
  }));
  assert.equal(result.status, "offen");
  assert.match(result.note, /Wirkung noch offen/u);
  assert.deepEqual(result.causes.map((cause) => cause.kind), ["offen"]);
  assert.equal(task(result).kind, "warten");
});

test("Änderung noch nicht gelesen, Google seit Monaten nicht da → gleich anmelden statt abwarten", () => {
  const result = findCauses(input(fallsFrom13, { changes: [{ date: "2026-12-15", summary: "Inhalt", trigger: "skript" }], crawls: ["2026-09-14"] }));
  assert.equal(result.status, "offen");
  const next = task(result);
  assert.equal(next.kind, "indexierung");
  assert.match(next.reason, /14\.09\.2026/u);
  assert.equal(next.url, "https://example.de/x");
});

test("Änderung noch nicht gelesen, Google hat die Seite nie besucht → anmelden", () => {
  const result = findCauses(input(fallsFrom13, { changes: [{ date: "2026-12-15", summary: "Inhalt", trigger: "skript" }], crawls: [] }));
  assert.equal(result.status, "offen");
  assert.equal(task(result).kind, "indexierung");
});

test("Platz stabil, Impressionen −40 %, Website −35 % → Nachfrage/Saison, nichts tun", () => {
  const data = series(window.previousFrom, END, (date) => ({ position: 5, impressions: date >= window.from ? 12 : 20 }));
  const result = findCauses(input(data, { site: { current: 650, previous: 1000 } }));
  assert.equal(result.causes[0].kind, "nachfrage");
  assert.equal(task(result).kind, "nichts");
});

test("neue Domain in den Top 5 vor uns → Konkurrenz", () => {
  const data = series(window.previousFrom, END, (date) => ({ position: date >= "2026-12-08" ? 9 : 4 }));
  const result = findCauses(input(data, { competitors: [{ domain: "neu-umzug.de", rank: 2, date: "2026-12-09", isNew: true, portal: false }] }));
  assert.equal(result.causes[0].kind, "konkurrenz");
  assert.match(result.causes[0].text, /neu-umzug\.de/u);
  assert.equal(task(result).kind, "vergleichen");
});

test("andere eigene URL übernimmt die Suchanfrage → Kannibalisierung", () => {
  const data = series(window.previousFrom, END, (date) => ({ position: 6, impressions: date >= window.from ? 3 : 20 }));
  const result = findCauses(input(data, { cannibal: [{ query: "entrümpelung siegen", path: "/blog/x", impressions: 300, ownBefore: 400, ownNow: 40 }] }));
  assert.equal(result.causes[0].kind, "kannibalisierung");
  assert.equal(result.causes[0].other, "/blog/x");
  assert.equal(task(result).kind, "kannibalisierung");
});

test("Datum fällt in ein Google-Update → möglich: Google-Update", () => {
  const result = findCauses(input(fallsFrom13, { googleUpdates: [{ title: "December 2026 core update", from: "2026-12-10", to: "2026-12-18" }] }));
  assert.equal(result.causes[0].kind, "google-update");
  assert.equal(result.causes[0].confidence, "möglich");
});

test("Seite nicht im Index → Index-Problem vor allem anderen", () => {
  const result = findCauses(input(fallsFrom13, {
    index: { indexed: false, coverage: "Gefunden – zurzeit nicht indexiert", checkedAt: "2026-12-20", canonicalOther: null },
    changes: [{ date: "2026-12-05", summary: "Titel", trigger: "admin" }],
    crawls: ["2026-12-12"],
    competitors: [{ domain: "andere.de", rank: 1, date: "2026-12-14", isNew: true, portal: false }],
  }));
  assert.deepEqual(result.causes.map((cause) => cause.kind), ["index"]);
  assert.equal(result.causes[0].confidence, "sicher");
  const next = task(result);
  assert.equal(next.kind, "indexierung");
  assert.equal(next.url, "https://example.de/x");
});

test("Platz gleich, Klickrate fällt → Snippet bzw. Kartenblock", () => {
  const data = series(window.previousFrom, END, (date) => ({ position: 4, impressions: 20, clicks: date >= window.from ? 1 : 4 }));
  assert.equal(findCauses(input(data)).causes[0].kind, "snippet");
  const withMap = findCauses(input(data, { serpFeatures: [{ feature: "Kartenblock", date: "2026-12-10" }] }));
  assert.equal(withMap.causes[0].kind, "kartenblock");
});

test("stabil → keine Ursachen, höchstens 3 Ursachen", () => {
  assert.deepEqual(findCauses(input(steady)).causes, []);
  const many = findCauses(input(fallsFrom13, {
    changes: [{ date: "2026-12-05", summary: "Titel", trigger: "admin" }],
    crawls: ["2026-12-12"],
    competitors: [1, 2].map((rank) => ({ domain: `d${rank}.de`, rank, date: "2026-12-14", isNew: true, portal: false })),
    cannibal: [{ query: "q", path: "/blog/x", impressions: 30, ownBefore: 40, ownNow: 4 }],
    googleUpdates: [{ title: "U", from: "2026-12-10", to: "2026-12-18" }],
  }));
  assert.equal(many.causes.length, 3);
});
