import { getAdminIdToken } from "@/lib/adminIdToken";
import type { Verdict } from "@/lib/seoChange";
import type { SeoEventType } from "@/types/seo/SeoHistory";
import { SEO_OWNER_ID } from "../useSeoCenter";

/** Anmeldedaten für die Server Actions des Verlaufs. */
export const authInput = async () => ({ token: await getAdminIdToken(), ownerId: SEO_OWNER_ID });

export const day = (value: string | number) =>
  new Date(value).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Berlin" });

export const num = (value: number) => Math.round(value).toLocaleString("de-DE");
export const place = (value: number | null) => (value === null ? "–" : value.toLocaleString("de-DE", { maximumFractionDigits: 1 }));

export const VERDICT_LABELS: Record<Verdict, { text: string; tone: string }> = {
  gestiegen: { text: "▲ gestiegen", tone: "bg-emerald-50 text-emerald-800" },
  gefallen: { text: "▼ gefallen", tone: "bg-red-50 text-red-800" },
  verschwunden: { text: "▼ verschwunden", tone: "bg-red-50 text-red-800" },
  neu: { text: "★ neu sichtbar", tone: "bg-blue-50 text-blue-800" },
  stabil: { text: "● stabil", tone: "bg-slate-100 text-slate-700" },
  "zu wenig Daten": { text: "zu wenig Daten", tone: "bg-slate-50 text-slate-500" },
};

export const TRIGGER_LABELS: Record<string, string> = {
  admin: "von Hand im Admin",
  "seo-center": "SEO-Center",
  "money-loop": "Money-Page-Automatik",
  autopilot: "Autopilot",
  lokalisierung: "Lokalisierung",
  "optimierung-cron": "Optimierungs-Automatik",
  mcp: "Claude (MCP)",
  skript: "Skript",
  zuruecksetzen: "Wiederhergestellt",
  vorlage: "Vorlage",
};

export const button = "inline-flex items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50";
export const quietButton = "inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 py-2 text-sm font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-50";
export const primaryButton = "inline-flex items-center justify-center gap-2 rounded-md bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50";

/** Art eines Ereignisses in Alltagssprache, mit Farbe. */
export const EVENT_LABELS: Record<SeoEventType, { text: string; tone: string }> = {
  aenderung: { text: "Eigene Änderung", tone: "bg-blue-50 text-blue-800" },
  vorlage: { text: "Vorlage geändert", tone: "bg-blue-50 text-blue-800" },
  deploy: { text: "Code geändert", tone: "bg-slate-100 text-slate-700" },
  automatik: { text: "Automatik", tone: "bg-violet-50 text-violet-800" },
  "index-gelesen": { text: "Google hat gelesen", tone: "bg-emerald-50 text-emerald-800" },
  "index-status": { text: "Google-Index", tone: "bg-amber-50 text-amber-800" },
  canonical: { text: "Hauptadresse", tone: "bg-amber-50 text-amber-800" },
  serp: { text: "Top 5 verändert", tone: "bg-orange-50 text-orange-800" },
  "google-update": { text: "Google-Update", tone: "bg-red-50 text-red-800" },
  nachfrage: { text: "Nachfrage", tone: "bg-sky-50 text-sky-800" },
  kannibalisierung: { text: "Doppelbelegung", tone: "bg-fuchsia-50 text-fuchsia-800" },
};
