import assert from "node:assert/strict";
import test from "node:test";
import { analyzeTerms, termFrequencies } from "./seoTermAnalysis";

test("termFrequencies ignores stop words and counts bigrams", () => {
  const { frequencies } = termFrequencies("Die Halteverbotszone beantragen und die Halteverbotszone beantragen lassen.");
  assert.equal(frequencies.get("halteverbotszone"), 2);
  assert.equal(frequencies.get("halteverbotszone beantragen"), 2);
  assert.equal(frequencies.has("die"), false);
});

test("terms used by most competitors are reported with our status", () => {
  const competitors = [
    "Umzug Olpe: Halteverbotszone, Möbelmontage und Umzugskartons. Halteverbotszone früh beantragen.",
    "Ihr Umzug mit Halteverbotszone und Umzugskartons in Olpe.",
    "Halteverbotszone und Möbelmontage beim Umzug in Olpe, dazu Umzugskartons.",
    "Umzugskartons und Halteverbotszone – Umzug Olpe ganz entspannt.",
  ];
  const terms = analyzeTerms({ competitorTexts: competitors, ownText: "Umzug in Olpe mit Umzugskartons Umzugskartons Umzugskartons", exclude: ["olpe"] });
  const byTerm = new Map(terms.map((term) => [term.term, term]));
  assert.equal(byTerm.get("halteverbotszone")?.status, "fehlt");
  assert.equal(byTerm.get("halteverbotszone")?.coverage, 4);
  assert.notEqual(byTerm.get("umzugskartons")?.status, "fehlt");
  assert.equal(byTerm.has("olpe"), false);
});
