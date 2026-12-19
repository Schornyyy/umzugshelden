import "server-only";

import { getAdminDatabase } from "@/lib/firebaseAdmin";
import {
  SEO_LANDING_CAMPAIGN_COLLECTION,
  SEO_LANDING_PAGE_COLLECTION,
  seoLandingPageId,
} from "@/lib/seoLandingPages";
import { cities } from "@/statics/Lists";
import type { CityServiceKey } from "@/types/city/CityServicePage";
import type {
  SeoLandingCampaign,
  SeoLandingPage,
} from "@/types/landingpage/SeoLandingPage";
import { slugify } from "@/utils/slugify";

export function serializeSeoLandingCampaign(
  id: string,
  data: FirebaseFirestore.DocumentData,
): SeoLandingCampaign {
  return {
    id,
    ownerId: String(data.ownerId),
    keyword: String(data.keyword),
    keywordSlug: String(data.keywordSlug),
    serviceKey: data.serviceKey,
    stage: data.stage,
    published: data.published === true,
    cityCount: Number(data.cityCount || 0),
    completedCities: Number(data.completedCities || 0),
    sourceCount:
      typeof data.researchIndex?.sourceCount === "number"
        ? data.researchIndex.sourceCount
        : undefined,
    warnings: Array.isArray(data.warnings) ? data.warnings.map(String) : [],
    lastError: typeof data.lastError === "string" ? data.lastError : null,
    createdAt: Number(data.createdAt || 0),
    updatedAt: Number(data.updatedAt || 0),
  };
}

export async function getPublishedSeoLandingPage(
  keywordSlug: string,
  citySlug: string,
): Promise<SeoLandingPage | null> {
  const snapshot = await getAdminDatabase()
    .collection(SEO_LANDING_PAGE_COLLECTION)
    .doc(seoLandingPageId(keywordSlug, citySlug))
    .get();
  if (!snapshot.exists || snapshot.get("published") !== true) return null;
  return { ...(snapshot.data() as Omit<SeoLandingPage, "id">), id: snapshot.id };
}

export async function listPublishedSeoLandingPageRecords(): Promise<
  Array<Pick<SeoLandingPage, "keywordSlug" | "citySlug" | "updatedAt">>
> {
  const snapshot = await getAdminDatabase()
    .collection(SEO_LANDING_PAGE_COLLECTION)
    .where("published", "==", true)
    .select("keywordSlug", "citySlug", "updatedAt")
    .get();
  return snapshot.docs.map((document) => ({
    keywordSlug: String(document.get("keywordSlug")),
    citySlug: String(document.get("citySlug")),
    updatedAt: Number(document.get("updatedAt") || 0),
  }));
}

/**
 * Legt eine Keyword-Kampagne an: Der Cron erstellt danach für jeden Ort eine Landingpage
 * („<Keyword> <Ort>“), die erst nach Freigabe veröffentlicht wird.
 */
export async function createSeoLandingCampaignRecord(ownerId: string, keyword: string, serviceKey: CityServiceKey) {
  const keywordSlug = slugify(keyword);
  if (!keywordSlug) throw new Error("Das Keyword ergibt keine gültige URL.");
  const now = Date.now();
  const data = {
    ownerId,
    keyword,
    keywordSlug,
    serviceKey,
    stage: "research",
    published: false,
    cities,
    pendingCities: cities,
    cityCount: cities.length,
    completedCities: 0,
    warnings: [],
    retryCount: 0,
    failureCount: 0,
    createdAt: now,
    updatedAt: now,
  };
  try {
    await seoLandingCampaignReference(keywordSlug).create(data);
  } catch {
    throw new Error(`Für das Keyword „${keyword}“ existiert bereits eine Kampagne.`);
  }
  return serializeSeoLandingCampaign(keywordSlug, data);
}

export function seoLandingCampaignReference(campaignId: string) {
  return getAdminDatabase()
    .collection(SEO_LANDING_CAMPAIGN_COLLECTION)
    .doc(campaignId);
}
