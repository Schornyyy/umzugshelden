import type { AdminBlogMainCategory } from "@/types/blog/AdminBlogCategory";

/**
 * Adress-Teil je Blog-Hauptkategorie. Die Kategorie „entrümpelung“ heißt intern mit
 * Umlaut, die Ratgeber liegen aber unter /blog/entruempelung/… – Links und Sitemap
 * verwenden deshalb immer die Schreibweise ohne Umlaut.
 */
const CATEGORY_SLUGS: Record<AdminBlogMainCategory, string> = {
  umzug: "umzug",
  streicharbeit: "streicharbeit",
  ratgeber: "ratgeber",
  "entrümpelung": "entruempelung",
};

export function blogCategorySlug(category: string): string {
  return CATEGORY_SLUGS[category as AdminBlogMainCategory] ?? category;
}

function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment).normalize("NFC");
  } catch {
    return segment;
  }
}

/** Hauptkategorie aus einem Adress-Teil – mit oder ohne Umlaut, auch URL-kodiert. */
export function blogCategoryFromSegment(segment: string | undefined): AdminBlogMainCategory | undefined {
  if (!segment) return undefined;
  const decoded = decodeSegment(segment);
  return (Object.keys(CATEGORY_SLUGS) as AdminBlogMainCategory[]).find(
    (category) => category === decoded || CATEGORY_SLUGS[category] === decoded,
  );
}

/** Adress-Teile der Blog-Route dekodiert (Next.js liefert Umlaute teils URL-kodiert). */
export function decodeBlogSegments(segments: readonly string[]): string[] {
  return segments.map(decodeSegment);
}
