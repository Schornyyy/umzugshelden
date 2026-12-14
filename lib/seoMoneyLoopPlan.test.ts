import assert from "node:assert/strict";
import test from "node:test";
import { evaluateMoneyChange, rankDrop, selectMoneyCandidates } from "@/lib/seoMoneyLoopPlan";
import type { SeoCenterPage } from "@/types/seo/SeoCenter";

const page = (id: string, path: string, pageType: SeoCenterPage["pageType"], extra: Partial<SeoCenterPage> = {}) => ({
  id,
  path,
  pageType,
  keyword: `Keyword ${id}`,
  editable: true,
  inSitemap: true,
  score: 80,
  lastAuditId: "a",
  rankHistory: [] as SeoCenterPage["rankHistory"],
  ...extra,
});
const row = (path: string, impressions: number, position: number, intent: "money" | "info" = "money") => ({ path, impressions, position, intent });

test("selectMoneyCandidates bevorzugt Nachfrage mit Kaufabsicht und lässt Info-Seiten aus", () => {
  const pages = [
    page("olpe", "/stadt/olpe/entruempelung", "stadt-service"),
    page("wenden", "/stadt/wenden", "stadt", { score: 60 }),
    page("blog", "/blog/sperrmuell", "blog", { score: 30 }),
    page("code", "/umzugsservice", "static", { editable: false, score: 20 }),
    page("fine", "/stadt/attendorn", "stadt"),
    page("blocked", "/stadt/eslohe", "stadt", { score: 40 }),
  ];
  const rows = [row("/stadt/olpe/entruempelung", 40, 7), row("/stadt/olpe/entruempelung", 50, 2), row("/blog/sperrmuell", 500, 8, "info"), row("/stadt/attendorn", 30, 45)];
  const result = selectMoneyCandidates(pages, rows, { limit: 5, blockedPageIds: new Set(["blocked"]) });
  assert.deepEqual(result.map((candidate) => candidate.pageId), ["olpe", "wenden"]);
  assert.match(result[0].reason, /40 Impressionen/u);
});

test("selectMoneyCandidates erkennt Positionsverluste und nie analysierte Seiten", () => {
  const pages = [
    page("drop", "/stadt/olpe", "stadt", { rankHistory: [{ checkedAt: 1, rank: 5 }, { checkedAt: 2, rank: 12 }] }),
    page("new", "/stadt/lennestadt", "stadt", { lastAuditId: null, score: null }),
  ];
  const result = selectMoneyCandidates(pages, [], { limit: 1, blockedPageIds: new Set() });
  assert.equal(result.length, 1);
  assert.equal(result[0].pageId, "drop");
  assert.equal(rankDrop([{ checkedAt: 2, rank: null }, { checkedAt: 1, rank: 9 }]), 92);
  assert.equal(rankDrop([{ checkedAt: 1, rank: 9 }]), null);
});

test("evaluateMoneyChange unterscheidet Verbesserung, Schwankung und Verschlechterung", () => {
  const base = { clicks: 6, impressions: 200, ctr: 0.03, position: 8 };
  assert.equal(evaluateMoneyChange(base, { clicks: 9, impressions: 220, ctr: 0.04, position: 6.5 }).verdict, "improved");
  assert.equal(evaluateMoneyChange(base, { clicks: 6, impressions: 190, ctr: 0.03, position: 8.8 }).verdict, "neutral");
  assert.equal(evaluateMoneyChange(base, { clicks: 5, impressions: 150, ctr: 0.03, position: 12.5 }).verdict, "worse");
  assert.equal(evaluateMoneyChange(base, { clicks: 2, impressions: 210, ctr: 0.01, position: 8 }).verdict, "worse");
  assert.equal(evaluateMoneyChange({ clicks: 0, impressions: 4, ctr: 0, position: 30 }, { clicks: 0, impressions: 2, ctr: 0, position: 50 }).verdict, "neutral");
});
