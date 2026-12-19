import "server-only";

import { getAdminDatabase } from "@/lib/firebaseAdmin";
import {
  DEFAULT_GOOGLE_RATING,
  defaultReviewSettings,
  googleRatingOf,
  googleRatingSchema,
  reviewSettingsSchema,
  type GoogleRating,
  type ReviewSettings,
} from "@/lib/reviewSettings";
import { readStoredMapsProfile } from "@/lib/seoMapsProfile";

const MAPS_RATING_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1_000;

/** Bewertung aus dem täglichen Abruf des Google-Profils durch das SEO-Center, wenn aktuell. */
async function readMapsRating(): Promise<GoogleRating | null> {
  const ownerId = process.env.NEXT_PUBLIC_OWNERID?.trim();
  if (!ownerId) return null;
  const profile = await readStoredMapsProfile(ownerId);
  if (
    profile?.source !== "maps" ||
    Date.now() - Number(profile.fetchedAt || 0) > MAPS_RATING_MAX_AGE_MS
  ) {
    return null;
  }
  const parsed = googleRatingSchema.safeParse({
    ratingValue: profile.rating,
    reviewCount: profile.reviews,
  });
  return parsed.success ? parsed.data : null;
}

/**
 * Google-Gesamtwertung: aktueller Abruf des Profils, sonst der Admin-Wert,
 * sonst der zuletzt bekannte Stand.
 */
export async function getPublicGoogleRating(
  settings?: ReviewSettings,
): Promise<GoogleRating> {
  try {
    const [fromMaps, stored] = await Promise.all([
      readMapsRating(),
      settings ?? getPublicReviewSettings(),
    ]);
    return fromMaps ?? googleRatingOf(stored);
  } catch (error) {
    console.error("Google-Bewertung nicht verfügbar:", error);
    return settings ? googleRatingOf(settings) : DEFAULT_GOOGLE_RATING;
  }
}

export async function getPublicReviewSettings(): Promise<ReviewSettings> {
  const snapshot = await getAdminDatabase()
    .collection("page_builder_elements_umzugshelden")
    .doc("reviews")
    .get();

  return snapshot.exists
    ? reviewSettingsSchema.parse(snapshot.data())
    : defaultReviewSettings;
}
