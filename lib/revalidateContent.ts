import "server-only";

import { revalidatePath } from "next/cache";
import { invalidateBlogCaches, revalidateBlogRoutes } from "@/lib/blogCache";
import { collectionOf, isTemplatePath } from "@/lib/contentPages";
import { revalidateSafely } from "@/lib/seoPageTarget";

/** Alle öffentlichen Seiten neu erzeugen, die aus diesem Dokument entstehen. */
export function revalidateContent(path: string, documentPath: string, data: Record<string, unknown> | null) {
  const collection = collectionOf(documentPath);
  if (isTemplatePath(documentPath)) {
    try {
      revalidatePath("/stadt", "layout");
    } catch (error) {
      console.warn("Revalidierung fehlgeschlagen", path, error);
    }
  } else revalidateSafely(path);
  if (collection === "blogPages_umzugshelden") {
    const subcategory = String(data?.subcategorySlug ?? "");
    const slug = String(data?.slug ?? "");
    invalidateBlogCaches(subcategory, slug, String(data?.path ?? ""));
    revalidateBlogRoutes(subcategory, slug);
    revalidateSafely("/sitemaps/blog/sitemap.xml");
  }
  if (collection === "projects_umzugshelden") {
    revalidateSafely("/projekte");
    revalidateSafely("/sitemaps/static/sitemap.xml");
  }
  if (collection.startsWith("city")) revalidateSafely("/sitemaps/companycity/sitemap.xml");
}
