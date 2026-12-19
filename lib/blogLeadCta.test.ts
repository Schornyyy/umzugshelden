import assert from "node:assert/strict";
import test from "node:test";
import { blogServiceKey, splitForCtas } from "./blogLeadCta";

const page = (titel: string, mainCategory: "umzug" | "ratgeber" | "entrümpelung" | "streicharbeit" = "ratgeber") => ({ titel, mainCategory, keywords: [] });

test("service follows the article topic", () => {
  assert.equal(blogServiceKey(page("Sperrmüll in Siegen: Kosten und Anmeldung", "umzug")), "entruempelung");
  assert.equal(blogServiceKey(page("Wertstoffhof Olpe – Öffnungszeiten")), "entruempelung");
  assert.equal(blogServiceKey(page("Wände streichen vor dem Auszug")), "anstricharbeiten");
  assert.equal(blogServiceKey(page("Umzugskartons richtig packen", "umzug")), "umzugsservice");
  assert.equal(blogServiceKey({ ...page("Irgendwas"), serviceKey: "senior-umzug" }), "senior-umzug");
  // Thema schlägt pauschal gesetzten Service
  assert.equal(blogServiceKey({ ...page("Wertstoffhof Olpe: Öffnungszeiten"), serviceKey: "umzugsservice" }), "entruempelung");
  // Der Titel entscheidet vor Neben-Keywords
  assert.equal(blogServiceKey({ ...page("Entrümpelung Hilchenbach: Ratgeber", "entrümpelung"), keywords: ["Entrümpelung für Senioren"] }), "entruempelung");
});

test("CTAs come every few sections but never right before the end", () => {
  assert.deepEqual(splitForCtas([1, 2, 3, 4, 5, 6, 7], 3, 3), [[1, 2, 3], [4, 5, 6], [7]]);
  assert.deepEqual(splitForCtas([1, 2, 3], 3, 3), [[1, 2, 3]]);
  assert.deepEqual(splitForCtas([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13], 3, 2), [[1, 2, 3], [4, 5, 6], [7, 8, 9, 10, 11, 12, 13]]);
});
