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

export function rankLabel(rank: number | null | undefined) {
  return rank ? `#${rank.toLocaleString("de-DE", { maximumFractionDigits: 1 })}` : "–";
}

export function scoreTone(score: number | null | undefined) {
  if (score === null || score === undefined) return "text-slate-400";
  if (score >= 80) return "text-emerald-700";
  if (score >= 60) return "text-amber-700";
  return "text-red-700";
}
