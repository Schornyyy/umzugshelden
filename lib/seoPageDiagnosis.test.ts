import assert from "node:assert/strict";
import test from "node:test";
import { diagnoseSeoPage, googlePosition, unreadByGoogle, type SeoDiagnosisInput } from "@/lib/seoPageDiagnosis";
import { findImprovements } from "@/lib/seoAutopilotPlan";
import { selectMoneyCandidates } from "@/lib/seoMoneyLoopPlan";
import type { SeoCenterPage, SeoCompetitorProfile, SeoIndexStatus, SeoPageSearchQuery } from "@/types/seo/SeoCenter";

const at = (iso: string) => Date.parse(iso);
const index = (extra: Partial<SeoIndexStatus> = {}): SeoIndexStatus => ({
  indexed: true,
  coverage: "Gesendet und indexiert",
  lastCrawlAt: at("2026-12-15T10:00:00Z"),
  googleCanonical: "/stadt/siegen/entruempelung",
  contentUpdatedAt: at("2026-12-01T10:00:00Z"),
  checkedAt: at("2026-12-21T10:00:00Z"),
  ...extra,
});
const query = (text: string, extra: Partial<SeoPageSearchQuery> = {}): SeoPageSearchQuery => ({
  query: text, impressions: 20, clicks: 0, position: 12, previousPosition: null, intent: "money", matchesKeyword: true, otherPagePath: null, ...extra,
});
const profile = (domain: string, wordCount: number, features: Partial<SeoCompetitorProfile["features"]> = {}): SeoCompetitorProfile => ({
  rank: 1, domain, url: `https://${domain}`, title: "", h1: "", outline: [], wordCount, h2Count: 0, images: 0, internalLinks: 0, schemaTypes: [], technicalScore: 0,
  features: { faq: false, pricing: false, tables: 0, lists: 0, videos: 0, forms: 0, phoneLinks: 1, reviews: false, avgSentenceWords: 12, mainWords: wordCount, keywordInTitle: true, keywordInH1: true, keywordInUrl: false, keywordDensity: 1, ...features },
});
const input = (extra: Partial<SeoDiagnosisInput> = {}): SeoDiagnosisInput => ({
  page: { path: "/stadt/siegen/entruempelung", keyword: "Entrümpelung Siegen", locationName: "Siegen" },
  position: { value: 12, source: "gsc", impressions: 20 },
  index: index(),
  queries: [query("entrümpelung siegen")],
  serp: [], serpFeatures: [], isPortal: () => false, competitors: null, ownMapsRank: 1, maps: null,
  ...extra,
});

test("googlePosition nimmt die Search Console und nur ersatzweise den SERP-Test", () => {
  assert.deepEqual(googlePosition({ rank: 3, gsc: { clicks: 0, impressions: 40, ctr: 0, position: 14.2, updatedAt: 1 } }), { value: 14.2, source: "gsc", impressions: 40 });
  assert.equal(googlePosition({ rank: 3, gsc: { clicks: 0, impressions: 0, ctr: 0, position: null, updatedAt: 1 } }).source, "serp");
  assert.equal(googlePosition({ rank: null }).source, null);
});

test("unreadByGoogle erkennt nie gelesene und veraltete Fassungen", () => {
  assert.equal(unreadByGoogle(undefined), null);
  assert.equal(unreadByGoogle(index()), null);
  assert.match(unreadByGoogle(index({ lastCrawlAt: null }))!, /noch nie gelesen/u);
  assert.match(unreadByGoogle(index({ lastCrawlAt: at("2026-09-14T10:00:00Z") }))!, /letzter Besuch 14\.9\.2026/u);
  assert.ok(unreadByGoogle(index(), at("2026-12-19T10:00:00Z")));
});

test("eine Google unbekannte Seite hat als Hauptproblem den Index, nicht den Text", () => {
  const result = diagnoseSeoPage(input({ index: index({ indexed: false, coverage: "URL ist Google nicht bekannt", lastCrawlAt: null, googleCanonical: null }), queries: [] }));
  assert.equal(result.findings[0].source, "Google-Index");
  assert.equal(result.findings[0].severity, "hoch");
  assert.equal(result.findings.filter((finding) => finding.source === "Search Console").length, 0);
  assert.ok(result.rewriteBlockedReason);
});

test("eine gut platzierte andere Seite wird nicht abgeschwächt, solange diese nicht im Index ist", () => {
  const home = query("umzugsunternehmen olpe", { otherPagePath: "/", position: 6.9 });
  const missing = index({ indexed: false, lastCrawlAt: null, googleCanonical: null });
  const finding = (state: SeoIndexStatus, entry: SeoPageSearchQuery) => diagnoseSeoPage(input({ index: state, queries: [entry] })).findings.find((item) => item.problem.includes("andere eigene Seite"))!;
  assert.equal(finding(missing, home).severity, "mittel");
  assert.match(finding(missing, home).fix, /nicht abschwächen/u);
  assert.match(finding(index(), home).fix, /nicht abschwächen/u);
  assert.match(finding(index(), { ...home, position: 18 }).fix, /nur kurz anreißen/u);
});

test("Befunde aus Search Console, Top 5 und Maps nennen Belege", () => {
  const result = diagnoseSeoPage(
    input({
      queries: [query("entrümpelung siegen", { otherPagePath: "/stadt/siegen", impressions: 9 }), query("haushaltsauflösung siegen", { position: 8 })],
      competitors: { analyzedAt: 1, own: profile("umzugshelden.io", 1812, { phoneLinks: 0 }), competitors: [profile("a.de", 256), profile("b.de", 442), profile("c.de", 275)], terms: [] },
      serp: [{ rank: 1, domain: "portal.de", url: "", urlIsExact: true, title: "", description: "", isOwn: false }, { rank: 2, domain: "portal.de", url: "", urlIsExact: true, title: "", description: "", isOwn: false }],
      isPortal: (domain) => domain === "portal.de",
      serpFeatures: ["local_pack"],
      ownMapsRank: null,
    }),
  );
  const text = result.findings.map((finding) => `${finding.severity}|${finding.problem}|${finding.evidence}`).join("\n");
  assert.match(text, /hoch\|Google zeigt für das Thema eine andere eigene Seite: \/stadt\/siegen/u);
  assert.match(text, /hoch\|Der Kartenblock/u);
  assert.match(text, /hoch\|Anklickbare Telefonnummer fehlt bei uns\.\|3 von 3/u);
  assert.match(text, /mittel\|Unsere Seite ist deutlich länger als die Top 5.*\|Wir 1812 Wörter, Top 5 im Mittel 275/u);
  assert.match(text, /„haushaltsauflösung siegen“ Platz 8/u);
  assert.match(text, /niedrig\|2 der Top 5 sind Portale/u);
  assert.deepEqual(result.findings.map((finding) => finding.severity), [...result.findings.map((finding) => finding.severity)].sort((left, right) => ["hoch", "mittel", "niedrig"].indexOf(left) - ["hoch", "mittel", "niedrig"].indexOf(right)));
});

test("Automatik und Autopilot lassen Seiten aus, deren Fassung Google nicht kennt", () => {
  const page = (id: string, state?: SeoIndexStatus) =>
    ({ id, path: `/stadt/${id}`, pageType: "stadt", keyword: id, editable: true, inSitemap: true, score: 50, rank: 6, lastAuditId: "a", rankHistory: [], index: state }) as unknown as SeoCenterPage;
  const pages = [page("gelesen", index()), page("ungelesen", index({ lastCrawlAt: at("2026-09-14T10:00:00Z") })), page("ohne-daten")];
  assert.deepEqual(selectMoneyCandidates(pages, [], { limit: 5, blockedPageIds: new Set() }).map((entry) => entry.pageId).sort(), ["gelesen", "ohne-daten"]);
  const rows = pages.map((entry) => ({ keys: ["entrümpelung olpe", `https://www.umzugshelden.io${entry.path}`], clicks: 0, impressions: 30, position: 9 }));
  assert.deepEqual(findImprovements(rows, pages, 5).map((entry) => entry.pageId).sort(), ["gelesen", "ohne-daten"]);
});
