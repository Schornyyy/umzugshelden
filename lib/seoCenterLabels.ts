import type { SeoPageType } from "@/types/seo/SeoCenter";

export const SEO_PAGE_TYPE_LABELS: Record<SeoPageType, string> = {
  home: "Startseite",
  static: "Statische Seite",
  blog: "Blog",
  stadt: "Stadtseite",
  "stadt-service": "Stadt-Service",
  "seo-landing": "SEO-Landingpage",
  projekt: "Projekt",
};

export const SEO_PRIORITY_STYLES = {
  hoch: "bg-red-50 text-red-700 border-red-200",
  mittel: "bg-amber-50 text-amber-800 border-amber-200",
  niedrig: "bg-slate-50 text-slate-600 border-slate-200",
} as const;

const SMALL_WORDS = new Set(["in", "im", "an", "am", "der", "die", "das", "den", "und", "von", "vom", "zum", "zur", "für", "mit", "bei", "nahe"]);

/**
 * Lesbarer Name einer Seite aus ihrem Ziel-Keyword („entrümpelung siegen“ → „Entrümpelung Siegen“).
 * Ohne Keyword bleibt der Pfad.
 */
export function seoPageName(page: { keyword?: string | null; path: string }) {
  const keyword = page.keyword?.trim();
  if (!keyword) return page.path === "/" ? "Startseite" : page.path;
  return keyword
    .split(/\s+/u)
    .map((word, index) => (index && SMALL_WORDS.has(word) ? word : word.charAt(0).toLocaleUpperCase("de-DE") + word.slice(1)))
    .join(" ");
}

export function rankLabel(rank: number | null | undefined) {
  return rank ? `#${rank.toLocaleString("de-DE", { maximumFractionDigits: 1 })}` : "–";
}

export function scoreTone(score: number | null | undefined) {
  if (score === null || score === undefined) return "text-slate-400";
  if (score >= 80) return "text-emerald-700";
  if (score >= 60) return "text-amber-700";
  return "text-red-700";
}
