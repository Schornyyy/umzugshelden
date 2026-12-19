import "server-only";

import { fetchMapsRanking } from "@/lib/dataForSeo";
import { getAdminDatabase } from "@/lib/firebaseAdmin";
import { cityCoordinates } from "@/statics/Lists";
import type { SeoMapsProfile } from "@/types/seo/SeoCenter";

const PROFILE_COLLECTION = "seoCenterMapsProfile";
const PROFILE_MAX_AGE_MS = 24 * 60 * 60 * 1_000;
/** Firmensitz laut Impressum/Schema (In der Trift 1, 57489 Drolshagen). */
const COMPANY_LOCATION = cityCoordinates.Drolshagen;

const memory = new Map<string, Promise<SeoMapsProfile>>();

async function loadProfile(ownerId: string): Promise<SeoMapsProfile> {
  const reference = getAdminDatabase().collection(PROFILE_COLLECTION).doc(ownerId);
  const cached = await reference.get();
  if (cached.exists && Date.now() - Number(cached.get("fetchedAt") || 0) < PROFILE_MAX_AGE_MS) return cached.data() as SeoMapsProfile;

  const { results } = await fetchMapsRanking({ keyword: "Umzugshelden", locationCoordinate: `${COMPANY_LOCATION.lat},${COMPANY_LOCATION.lng}` });
  const own = results.find((result) => result.isOwn);
  const profile: SeoMapsProfile =
    own && typeof own.latitude === "number" && typeof own.longitude === "number"
      ? {
          title: own.title,
          category: own.category,
          additionalCategories: own.additionalCategories ?? [],
          rating: own.rating,
          reviews: own.reviews,
          photos: own.photos ?? 0,
          claimed: own.claimed ?? false,
          latitude: own.latitude,
          longitude: own.longitude,
          source: "maps",
          fetchedAt: Date.now(),
        }
      : {
          title: "Umzugshelden",
          category: "",
          additionalCategories: [],
          rating: null,
          reviews: 0,
          photos: 0,
          claimed: false,
          latitude: COMPANY_LOCATION.lat,
          longitude: COMPANY_LOCATION.lng,
          source: "fallback",
          fetchedAt: Date.now(),
        };
  await reference.set(profile);
  return profile;
}

/** Zuletzt gespeichertes Google-Profil ohne neue Abfrage (für öffentliche Seiten). */
export async function readStoredMapsProfile(ownerId: string): Promise<SeoMapsProfile | null> {
  const snapshot = await getAdminDatabase().collection(PROFILE_COLLECTION).doc(ownerId).get();
  return snapshot.exists ? (snapshot.data() as SeoMapsProfile) : null;
}

/** Unser Google-Profil (einmal täglich abgefragt; parallele Analysen teilen sich die Abfrage). */
export function getOwnMapsProfile(ownerId: string): Promise<SeoMapsProfile> {
  const pending = memory.get(ownerId);
  if (pending) return pending;
  const promise = loadProfile(ownerId).finally(() => setTimeout(() => memory.delete(ownerId), 60_000));
  memory.set(ownerId, promise);
  return promise;
}
