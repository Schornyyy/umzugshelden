import type { SeoMapsDiagnosis, SeoMapsProfile, SeoMapsResult, SeoPageType } from "@/types/seo/SeoCenter";

/**
 * Ursachenanalyse für die Google-Maps-Sichtbarkeit je Ort.
 * Google gewichtet im Kartenbereich drei Dinge: Entfernung (Standort des Profils
 * zum Suchenden), Relevanz (Kategorie, Name, Leistungen) und Bekanntheit
 * (Anzahl/Qualität der Bewertungen, Fotos, Aktivität). Die Diagnose vergleicht
 * unser Profil genau darin mit den Top 3 des Ortes.
 */

/** Gattungs-Keyword, wie Menschen vor Ort in Google Maps suchen (ohne Ortsnamen). */
const MAPS_KEYWORDS: Record<string, string> = {
  umzugsservice: "Umzugsunternehmen",
  entruempelung: "Entrümpelung",
  anstricharbeiten: "Anstricharbeiten",
  "moebel-service": "Möbelmontage",
  "senior-umzug": "Seniorenumzug",
};

export function mapsKeywordFor(page: { pageType: SeoPageType; path: string }): string | null {
  if (page.pageType === "stadt" || page.pageType === "home") return "Umzugsunternehmen";
  if (page.pageType === "stadt-service") return MAPS_KEYWORDS[page.path.split("/").filter(Boolean)[2] ?? ""] ?? null;
  return null;
}

export function distanceKm(from: { lat: number; lng: number }, to: { lat: number; lng: number }) {
  const radians = (value: number) => (value * Math.PI) / 180;
  const deltaLat = radians(to.lat - from.lat);
  const deltaLng = radians(to.lng - from.lng);
  const a = Math.sin(deltaLat / 2) ** 2 + Math.cos(radians(from.lat)) * Math.cos(radians(to.lat)) * Math.sin(deltaLng / 2) ** 2;
  return Math.round(6_371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 10) / 10;
}

function median(values: number[]) {
  if (!values.length) return 0;
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}

const format = (value: number) => value.toLocaleString("de-DE", { maximumFractionDigits: 1 });

export function diagnoseMaps(input: {
  keyword: string;
  location: string;
  center: { lat: number; lng: number };
  results: SeoMapsResult[];
  ownRank: number | null;
  profile: SeoMapsProfile;
}): SeoMapsDiagnosis {
  const { profile, center, location } = input;
  const own = { lat: profile.latitude, lng: profile.longitude };
  const ownDistance = distanceKm(own, center);
  const competitors = input.results.filter((result) => !result.isOwn);
  const top3 = competitors.slice(0, 3);
  const located = (result: SeoMapsResult) => typeof result.latitude === "number" && typeof result.longitude === "number";
  const top3Distances = top3.filter(located).map((result) => distanceKm({ lat: result.latitude!, lng: result.longitude! }, center));
  const avgDistance = top3Distances.length ? Math.round((top3Distances.reduce((sum, value) => sum + value, 0) / top3Distances.length) * 10) / 10 : null;
  const medianReviews = median(top3.map((result) => result.reviews));
  const rated = top3.filter((result) => result.rating !== null);
  const avgRating = rated.length ? Math.round((rated.reduce((sum, result) => sum + (result.rating ?? 0), 0) / rated.length) * 10) / 10 : null;
  const withPhotos = top3.filter((result) => typeof result.photos === "number");
  const medianPhotos = withPhotos.length ? median(withPhotos.map((result) => result.photos!)) : null;
  const categories = [...new Set(top3.map((result) => result.category).filter(Boolean))];
  const localCompetitors = competitors.filter((result) =>
    located(result)
      ? distanceKm({ lat: result.latitude!, lng: result.longitude! }, center) <= 5
      : Boolean(result.address) && result.address.toLocaleLowerCase("de-DE").includes(location.toLocaleLowerCase("de-DE")),
  ).length;

  const reasons: SeoMapsDiagnosis["reasons"] = [];
  const actions: string[] = [];
  const visible = input.ownRank !== null;

  // 1. Entfernung – der stärkste Faktor, lässt sich nur mit einem echten Standort ändern
  if (ownDistance > 12 && (avgDistance === null || avgDistance < ownDistance / 2)) {
    reasons.push({
      factor: "Entfernung",
      severity: ownDistance > 25 ? "hoch" : "mittel",
      text:
        avgDistance !== null
          ? `Unser Profil-Standort liegt ${format(ownDistance)} km von ${location} entfernt, die Top 3 im Schnitt nur ${format(avgDistance)} km. Im Kartenbereich zeigt Google fast nur Anbieter in der Nähe des Suchenden.`
          : `Unser Profil-Standort liegt ${format(ownDistance)} km von ${location} entfernt. Im Kartenbereich zeigt Google fast nur Anbieter in der Nähe des Suchenden.`,
    });
    actions.push(
      `${location} im Google-Unternehmensprofil als Einzugsgebiet eintragen und Aufträge dort mit Fotos und Beiträgen („Umzug in ${location}“) dokumentieren – das stärkt die Relevanz, ersetzt aber keinen Standort.`,
      `Für ${location} vor allem über die Stadtseite (organische Suche) gewinnen; ein Profil mit Adresse vor Ort ist nur mit echtem, besetztem Standort zulässig (keine virtuellen Büros).`,
    );
  }
  if (localCompetitors >= 3) {
    reasons.push({
      factor: "Konkurrenz vor Ort",
      severity: ownDistance > 12 ? "mittel" : "niedrig",
      text: `${localCompetitors} der angezeigten Anbieter sitzen direkt in ${location} (≤ 5 km) – sie haben bei Suchen vor Ort einen Entfernungsvorteil.`,
    });
  }

  // 2. Bekanntheit: Bewertungen, Sterne, Fotos
  if (medianReviews > 0 && profile.reviews < medianReviews * 0.6) {
    reasons.push({
      factor: "Bewertungen",
      severity: profile.reviews < medianReviews * 0.3 ? "hoch" : "mittel",
      text: `Die Top 3 haben im Median ${medianReviews} Bewertungen, wir ${profile.reviews}.`,
    });
    actions.push(`Nach jedem Auftrag aktiv um eine Google-Bewertung bitten (Link/QR-Code) – idealerweise mit Ortsnamen im Text, z. B. „Umzug von … nach ${location}“.`);
  }
  if (avgRating !== null && profile.rating !== null && profile.rating < avgRating - 0.2) {
    reasons.push({ factor: "Sterne", severity: "niedrig", text: `Ø ${format(avgRating)}★ bei den Top 3, wir ${format(profile.rating)}★.` });
  }
  if (medianPhotos !== null && profile.photos < medianPhotos) {
    reasons.push({ factor: "Fotos", severity: "niedrig", text: `Die Top 3 haben im Median ${medianPhotos} Fotos, wir ${profile.photos}.` });
    actions.push("Regelmäßig echte Fotos von Team, Fahrzeugen und Einsätzen ins Profil laden.");
  }

  // 3. Relevanz: passt unsere Kategorie zu dem, was Google für das Keyword zeigt?
  const ourCategories = [profile.category, ...profile.additionalCategories].map((category) => category.toLocaleLowerCase("de-DE"));
  const missing = categories.filter((category) => !ourCategories.includes(category.toLocaleLowerCase("de-DE")));
  if (categories.length && missing.length === categories.length) {
    reasons.push({
      factor: "Kategorie",
      severity: "mittel",
      text: `Die Top 3 für „${input.keyword}“ sind als „${categories.join("“, „")}“ eingetragen – diese Kategorie fehlt in unserem Profil (Haupt: „${profile.category}“).`,
    });
    actions.push(`Passende Zusatzkategorie im Profil ergänzen, sofern die Leistung angeboten wird: „${missing[0]}“.`);
  }
  if (!profile.claimed) {
    reasons.push({ factor: "Profil", severity: "hoch", text: "Das Unternehmensprofil ist nicht beansprucht." });
  }

  if (visible && input.ownRank! > 3) {
    reasons.unshift({
      factor: "Konkurrenz vor Ort",
      severity: "niedrig",
      text: `Sichtbar auf Platz ${input.ownRank}, aber außerhalb der Top 3, die Google direkt in der Suche zeigt.`,
    });
  }
  const order = { hoch: 0, mittel: 1, niedrig: 2 };
  reasons.sort((left, right) => order[left.severity] - order[right.severity]);
  return {
    keyword: input.keyword,
    visible,
    ownRank: input.ownRank,
    distanceKm: ownDistance,
    top3: { avgDistanceKm: avgDistance, medianReviews, avgRating, medianPhotos, categories },
    localCompetitors,
    reasons,
    actions: [...new Set(actions)],
  };
}

/** Entfernungsbänder für die Gesamtauswertung. */
export const MAPS_DISTANCE_BANDS: Array<{ label: string; max: number }> = [
  { label: "bis 10 km", max: 10 },
  { label: "10–20 km", max: 20 },
  { label: "20–35 km", max: 35 },
  { label: "über 35 km", max: Infinity },
];
