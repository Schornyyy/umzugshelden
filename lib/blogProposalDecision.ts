import { stagePageWrite } from "@/lib/pageVersions";
import type { ChangeContext } from "@/types/seo/SeoHistory";
import "server-only";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { blogKeywordRegistryId, normalizeBlogKeyword } from "@/lib/blogKeywords";
import { generateBlogLeadCtaByPath } from "@/lib/blogLeadCtaAi";
import { getAdminDatabase } from "@/lib/firebaseAdmin";

const PROPOSAL_COLLECTION = "blogGenerationProposals";
const BLOG_COLLECTION = "blogPages_umzugshelden";
const KEYWORD_REGISTRY_COLLECTION = "blogKeywordRegistry";

/**
 * Übernimmt oder verwirft einen Blogvorschlag (Admin-Freigabe und Autopilot).
 * Übernehmen veröffentlicht den Artikel bzw. ersetzt den optimierten Artikel.
 */
export async function decideBlogProposal(input: { ownerId: string; proposalId: string; action: "accept" | "reject"; trigger?: "admin" | "autopilot" }) {
  const change: ChangeContext = {
    trigger: input.trigger ?? "admin",
    actor: input.trigger === "autopilot" ? "SEO-Autopilot" : "Admin (Ratgeber-Freigabe)",
    reason: "Ratgeber-Vorschlag übernommen",
  };
  const proposalId = input.proposalId;
  const database = getAdminDatabase();
  const proposalReference = database
    .collection(PROPOSAL_COLLECTION)
    .doc(proposalId);
  let publishedPath = "";
  await database.runTransaction(async (transaction) => {
    const document = await transaction.get(proposalReference);
    if (
      !document.exists ||
      document.get("ownerId") !== input.ownerId
    ) {
      throw new Error("Blogvorschlag nicht gefunden");
    }
    if (document.get("status") !== "pending") {
      throw new Error("Über diesen Blogvorschlag wurde bereits entschieden.");
    }
    const proposal = document.data()!;
    const draft = proposal.draft;
    const primaryKeyword = String(
      draft.primaryKeyword || proposal.keyword || draft.keywords?.[0] || "",
    );
    const primaryKeywordNormalized =
      draft.primaryKeywordNormalized ||
      normalizeBlogKeyword(primaryKeyword);
    if (!primaryKeywordNormalized) {
      throw new Error("Der Blogvorschlag enthält kein gültiges Hauptkeyword.");
    }
    const keywordReference = database
      .collection(KEYWORD_REGISTRY_COLLECTION)
      .doc(blogKeywordRegistryId(primaryKeyword));
    const keywordDocument = await transaction.get(keywordReference);
    const keywordRegistry = keywordDocument.data();
    if (input.action === "accept") {
      const now = Date.now();
      const targetBlogId =
        typeof proposal.targetBlogId === "string"
          ? proposal.targetBlogId
          : undefined;
      const duplicateKeywordBlogs = await transaction.get(
        database
          .collection(BLOG_COLLECTION)
          .where(
            "primaryKeywordNormalized",
            "==",
            primaryKeywordNormalized,
          ),
      );
      if (
        duplicateKeywordBlogs.docs.some(
          (blogDocument) => blogDocument.id !== targetBlogId,
        )
      ) {
        throw new Error(
          `Das Hauptkeyword "${primaryKeyword}" ist bereits einem anderen Blog zugeordnet.`,
        );
      }
      if (
        keywordDocument.exists &&
        keywordRegistry?.proposalId !== proposalId &&
        keywordRegistry?.blogId !== targetBlogId
      ) {
        throw new Error(
          `Das Hauptkeyword "${primaryKeyword}" ist bereits einem anderen Blog zugeordnet.`,
        );
      }
      let publishedBlogId: string;
      if (targetBlogId) {
        const pageReference = database
          .collection(BLOG_COLLECTION)
          .doc(targetBlogId);
        const currentPage = await transaction.get(pageReference);
        if (!currentPage.exists) {
          throw new Error("Der zu optimierende Blogartikel existiert nicht mehr.");
        }
        const current = currentPage.data()!;
        if (
          Number(current.updatedAt || 0) >
          Number(proposal.previousBlog?.updatedAt || 0)
        ) {
          throw new Error(
            "Der Blogartikel wurde nach Erstellung des Vorschlags geändert.",
          );
        }
        publishedBlogId = pageReference.id;
        publishedPath = String(current.path || "");
        stagePageWrite(transaction, { kind: "set", reference: pageReference, merge: true, data:
          {
            titel: draft.title,
            description: draft.description,
            keywords: draft.keywords,
            primaryKeyword,
            primaryKeywordNormalized,
            keywordType: draft.keywordType || "primary",
            meta_description: draft.metaDescription,
            serviceBlocks: draft.blocks,
            serviceKey: draft.serviceKey,
            cityName: draft.cityName,
            lastOptimizedAt: now,
            updatedAt: now,
          } }, current, change);
      } else {
        publishedPath = `${draft.mainCategory}/${draft.subcategorySlug}/${draft.slug}`;
        const duplicate = await transaction.get(
          database
            .collection(BLOG_COLLECTION)
            .where("path", "==", publishedPath)
            .limit(1),
        );
        if (!duplicate.empty) {
          throw new Error("Unter dieser Blog-URL existiert bereits ein Beitrag.");
        }
        const pageReference = database.collection(BLOG_COLLECTION).doc();
        publishedBlogId = pageReference.id;
        stagePageWrite(transaction, { kind: "create", reference: pageReference, data: {
          titel: draft.title,
          slug: draft.slug,
          path: publishedPath,
          parentId: null,
          description: draft.description,
          subcategorySlug: draft.subcategorySlug,
          mainCategory: draft.mainCategory,
          thumbnailUrl: null,
          keywords: draft.keywords,
          primaryKeyword,
          primaryKeywordNormalized,
          keywordType: draft.keywordType || "primary",
          meta_description: draft.metaDescription,
          sections: [],
          faq: [],
          blocks: [],
          serviceBlocks: draft.blocks,
          serviceKey: draft.serviceKey,
          cityName: draft.cityName,
          visible: true,
          createdAt: now,
          updatedAt: now,
        } }, null, change);
      }
      transaction.set(keywordReference, {
        keyword: primaryKeyword,
        normalizedKeyword: primaryKeywordNormalized,
        keywordType: draft.keywordType || "primary",
        status: "published",
        proposalId,
        blogId: publishedBlogId,
        ownerId: input.ownerId,
        expiresAt: null,
        updatedAt: now,
      });
    } else if (keywordRegistry?.proposalId === proposalId) {
      transaction.delete(keywordReference);
    }
    transaction.update(proposalReference, {
      status: input.action === "accept" ? "accepted" : "rejected",
      decidedAt: Date.now(),
      decidedBy: "admin",
    });
  });
  if (publishedPath) {
    revalidatePath(`/blog/${publishedPath}`);
    revalidatePath("/blog");
    revalidatePath("/sitemaps/blog/sitemap.xml");
    // Zum Artikel passende Anfrage-Texte (Popup + Zwischen-CTAs) im Hintergrund erzeugen
    const leadCtaPath = publishedPath;
    after(async () => {
      await generateBlogLeadCtaByPath(leadCtaPath).catch((error) => console.warn("Blog-CTA-Texte fehlgeschlagen", leadCtaPath, error));
    });
  }
  return { status: input.action === "accept" ? ("accepted" as const) : ("rejected" as const), publishedPath: publishedPath || undefined };
}
