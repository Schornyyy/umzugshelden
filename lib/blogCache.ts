import { revalidatePath } from "next/cache";
import { cacheManager } from "@/lib/cache";
import type { AdminBlogMainCategory } from "@/types/blog/BlogSubcategory";

/** Zwischenspeicher der Ratgeber – gemeinsam für Editor und „Stand wiederherstellen“. */

export const cacheKeyBySlug = (subcategorySlug: string, slug: string) => `BLOG_PAGE_${subcategorySlug}_${slug}`;
export const cacheKeyListBySub = (subcategorySlug: string, mainCategory?: AdminBlogMainCategory) =>
  `BLOG_PAGES_LIST_${mainCategory || "all"}_${subcategorySlug}`;
export const cacheKeyByPath = (path: string) => `BLOG_PAGE_PATH_${path}`;

export function invalidateBlogCaches(subcategorySlug: string, slug?: string, path?: string) {
  try {
    cacheManager.delete(cacheKeyListBySub(subcategorySlug));
    cacheManager.delete(cacheKeyListBySub(subcategorySlug, "umzug"));
    cacheManager.delete(cacheKeyListBySub(subcategorySlug, "streicharbeit"));
    cacheManager.delete(cacheKeyListBySub(subcategorySlug, "ratgeber"));
    cacheManager.delete(cacheKeyListBySub(subcategorySlug, "entrümpelung"));
    if (slug) cacheManager.delete(cacheKeyBySlug(subcategorySlug, slug));
    if (path) cacheManager.delete(cacheKeyByPath(path));
  } catch {}
}

export function revalidateBlogRoutes(subcategorySlug: string, slug?: string) {
  try {
    revalidatePath("/blog");
    revalidatePath(`/blog/${subcategorySlug}`);
    if (slug) revalidatePath(`/blog/${subcategorySlug}/${slug}`);
    revalidatePath("/blog", "layout");
  } catch {}
}
