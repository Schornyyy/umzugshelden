import assert from "node:assert/strict";
import test from "node:test";
import { eachDay, scoreTimeline } from "./seoScoreTimeline";

test("eachDay includes start and end", () => {
  assert.deepEqual(eachDay("2026-10-30", "2026-11-02"), ["2026-10-30", "2026-10-31", "2026-11-01", "2026-11-02"]);
});

test("score per day uses the latest audit of each page up to that day", () => {
  const at = (date: string, hour = 12) => Date.parse(`${date}T${String(hour).padStart(2, "0")}:00:00Z`);
  const days = scoreTimeline(
    [
      { pageId: "a", createdAt: at("2026-11-01"), score: 60 },
      { pageId: "b", createdAt: at("2026-11-02"), score: 80 },
      // Seite a wurde nach dem Umsetzen erneut analysiert
      { pageId: "a", createdAt: at("2026-11-03"), score: 90 },
    ],
    ["2026-10-31", "2026-11-01", "2026-11-02", "2026-11-03"],
  );
  assert.deepEqual(
    days.map((day) => [day.score, day.audited]),
    [[null, 0], [60, 1], [70, 2], [85, 2]],
  );
});
