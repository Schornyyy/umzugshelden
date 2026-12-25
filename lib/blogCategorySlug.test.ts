import assert from "node:assert/strict";
import test from "node:test";

import { blogCategoryFromSegment, blogCategorySlug, decodeBlogSegments } from "./blogCategorySlug";

test("Entrümpelung-Kategorie ist mit und ohne Umlaut erreichbar, Links ohne Umlaut", () => {
  assert.equal(blogCategorySlug("entrümpelung"), "entruempelung");
  assert.equal(blogCategorySlug("umzug"), "umzug");
  assert.equal(blogCategoryFromSegment("entruempelung"), "entrümpelung");
  assert.equal(blogCategoryFromSegment("entr%C3%BCmpelung"), "entrümpelung");
  assert.equal(blogCategoryFromSegment("entrümpelung"), "entrümpelung");
  assert.equal(blogCategoryFromSegment("unbekannt"), undefined);
  assert.deepEqual(decodeBlogSegments(["entr%C3%BCmpelung", "x"]), ["entrümpelung", "x"]);
});
