import assert from "node:assert/strict";
import test from "node:test";
import type { SeoMapsProfile, SeoMapsResult } from "@/types/seo/SeoCenter";
import { diagnoseMaps, distanceKm, mapsKeywordFor } from "./seoMapsDiagnosis";

const profile: SeoMapsProfile = {
  title: "Umzugshelden",
  category: "Umzugs- und Lagerservice",
  additionalCategories: [],
  rating: 4.7,
  reviews: 9,
  photos: 3,
  claimed: true,
  latitude: 51.008,
  longitude: 7.841,
  source: "maps",
  fetchedAt: 0,
};
const local = (rank: number, reviews: number): SeoMapsResult => ({
  rank,
  title: `Anbieter ${rank}`,
  domain: "",
  rating: 4.8,
  reviews,
  category: "Entrümplungsservice",
  address: "Bad Laasphe",
  isOwn: false,
  latitude: 50.93,
  longitude: 8.42,
  photos: 12,
  claimed: true,
});

test("distance between Olpe and Bad Laasphe is about 41 km", () => {
  const km = distanceKm({ lat: 51.008, lng: 7.841 }, { lat: 50.93, lng: 8.42 });
  assert.ok(km > 38 && km < 44, String(km));
});

test("far away city: distance, reviews, category and photos explain the missing visibility", () => {
  const diagnosis = diagnoseMaps({
    keyword: "Entrümpelung",
    location: "Bad Laasphe",
    center: { lat: 50.93, lng: 8.42 },
    results: [local(1, 40), local(2, 30), local(3, 25)],
    ownRank: null,
    profile,
  });
  assert.equal(diagnosis.visible, false);
  assert.equal(diagnosis.reasons[0].factor, "Entfernung");
  assert.deepEqual(new Set(diagnosis.reasons.map((reason) => reason.factor)), new Set(["Entfernung", "Konkurrenz vor Ort", "Bewertungen", "Fotos", "Kategorie"]));
  assert.equal(diagnosis.localCompetitors, 3);
});

test("maps keywords are generic per service", () => {
  assert.equal(mapsKeywordFor({ pageType: "stadt", path: "/stadt/olpe" }), "Umzugsunternehmen");
  assert.equal(mapsKeywordFor({ pageType: "stadt-service", path: "/stadt/olpe/entruempelung" }), "Entrümpelung");
  assert.equal(mapsKeywordFor({ pageType: "blog", path: "/blog/x" }), null);
});
