import "server-only";

import { blogKeywordRegistryId, normalizeBlogKeyword } from "@/lib/blogKeywords";
import { getAdminDatabase } from "@/lib/firebaseAdmin";
import { rawCities } from "@/statics/Lists";
import type { AdminBlogMainCategory } from "@/types/blog/AdminBlogCategory";
import type { CityServiceKey } from "@/types/city/CityServicePage";

export const BLOG_WORKFLOW_COLLECTION = "blogGenerationWorkflows";
export const BLOG_PROPOSAL_COLLECTION = "blogGenerationProposals";
const KEYWORD_REGISTRY_COLLECTION = "blogKeywordRegistry";
const SUBCATEGORY_COLLECTION = "blogSubcategories_umzugshelden";
const BLOG_COLLECTION = "blogPages_umzugshelden";
const KEYWORD_RESERVATION_MS = 24 * 60 * 60 * 1_000;

export function categoryForService(serviceKey: CityServiceKey): AdminBlogMainCategory {
  if (serviceKey === "entruempelung") return "entrümpelung";
  if (serviceKey === "anstricharbeiten") return "streicharbeit";
  if (serviceKey === "moebel-service") return "ratgeber";
  return "umzug";
}

export async function chooseSubcategory(mainCategory: AdminBlogMainCategory) {
  const snapshot = await getAdminDatabase()
    .collection(SUBCATEGORY_COLLECTION)
    .where("mainCategory", "==", mainCategory)
    .limit(1)
    .get();
  const document = snapshot.docs[0];
  if (!document) {
    throw new Error(`Für die Blog-Hauptkategorie ${mainCategory} fehlt eine Unterkategorie.`);
  }
  return String(document.get("slug"));
}

/**
 * Legt einen Blog-Workflow an, dessen Keyword die Pipeline selbst wählt – für eine
 * Stadt, zu der es für diese Leistung noch keinen Artikel und keinen Workflow gibt.
 */
export async function queueOpenBlogWorkflow(input: { ownerId: string; serviceKey: CityServiceKey; autopilotRunId?: string }) {
  const database = getAdminDatabase();
  const [blogs, workflows] = await Promise.all([
    database.collection(BLOG_COLLECTION).where("serviceKey", "==", input.serviceKey).select("cityName").get(),
    database.collection(BLOG_WORKFLOW_COLLECTION).where("ownerId", "==", input.ownerId).select("serviceKey", "cityName").get(),
  ]);
  const used = new Set([
    ...blogs.docs.map((document) => String(document.get("cityName") ?? "")),
    ...workflows.docs.filter((document) => document.get("serviceKey") === input.serviceKey).map((document) => String(document.get("cityName") ?? "")),
  ]);
  const cityName = rawCities.find((city) => !used.has(city)) ?? rawCities[0];
  const mainCategory = categoryForService(input.serviceKey);
  const reference = database.collection(BLOG_WORKFLOW_COLLECTION).doc();
  const now = Date.now();
  await reference.create({
    ownerId: input.ownerId,
    serviceKey: input.serviceKey,
    cityName,
    mainCategory,
    subcategorySlug: await chooseSubcategory(mainCategory),
    stage: "keyword",
    operation: "create",
    rejectedKeywords: [],
    retryCount: 0,
    ...(input.autopilotRunId ? { autopilotRunId: input.autopilotRunId } : {}),
    createdAt: now,
    updatedAt: now,
  });
  return { workflowId: reference.id, cityName };
}

/**
 * Legt einen Blog-Workflow für ein vorgegebenes Keyword an (überspringt die
 * Keyword-Suche der Pipeline) und reserviert das Keyword. Liefert null, wenn das
 * Keyword bereits einem Artikel oder Workflow gehört.
 */
export async function queueKeywordBlogWorkflow(input: {
  ownerId: string;
  keyword: string;
  serviceKey: CityServiceKey;
  cityName: string;
  titleIdea: string;
  searchIntent: string;
  supportingKeywords: string[];
  autopilotRunId?: string;
}) {
  const database = getAdminDatabase();
  const normalized = normalizeBlogKeyword(input.keyword);
  if (!normalized) return null;
  const mainCategory = categoryForService(input.serviceKey);
  const subcategorySlug = await chooseSubcategory(mainCategory);
  const workflowReference = database.collection(BLOG_WORKFLOW_COLLECTION).doc();
  const registryReference = database.collection(KEYWORD_REGISTRY_COLLECTION).doc(blogKeywordRegistryId(input.keyword));
  const now = Date.now();
  const created = await database.runTransaction(async (transaction) => {
    const registry = await transaction.get(registryReference);
    const expired = registry.get("status") === "reserved" && Number(registry.get("expiresAt") || 0) < now;
    if (registry.exists && !expired) return false;
    transaction.set(registryReference, {
      keyword: input.keyword,
      normalizedKeyword: normalized,
      keywordType: "primary",
      status: "reserved",
      workflowId: workflowReference.id,
      ownerId: input.ownerId,
      expiresAt: now + KEYWORD_RESERVATION_MS,
      updatedAt: now,
    });
    transaction.create(workflowReference, {
      ownerId: input.ownerId,
      operation: "create",
      serviceKey: input.serviceKey,
      cityName: input.cityName,
      mainCategory,
      subcategorySlug,
      keyword: input.keyword,
      primaryKeywordNormalized: normalized,
      keywordType: "primary",
      titleIdea: input.titleIdea,
      searchIntent: input.searchIntent,
      supportingKeywords: input.supportingKeywords.slice(0, 40),
      stage: "research",
      rejectedKeywords: [],
      retryCount: 0,
      ...(input.autopilotRunId ? { autopilotRunId: input.autopilotRunId } : {}),
      createdAt: now,
      updatedAt: now,
    });
    return true;
  });
  return created ? workflowReference.id : null;
}
