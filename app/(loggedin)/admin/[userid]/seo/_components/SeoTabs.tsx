"use client";

import type { SeoKeywordFilter } from "@/lib/seoKeywordReport";
import { Bot, CalendarRange, FileText, LayoutDashboard, ListOrdered, ListTodo, ScanSearch, Swords } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { RankingFilter } from "./insights/RankingsTable";

/** Bereiche des SEO-Centers – Auswertung wie bei Sistrix, dann Seiten, Aufgaben und Einstellungen. */
export const SEO_TABS = [
  { key: "overview", label: "Übersicht", icon: LayoutDashboard },
  { key: "rankings", label: "Rankings", icon: ListOrdered },
  { key: "serps", label: "SERPs", icon: ScanSearch },
  { key: "weekly", label: "Wochenvergleich", icon: CalendarRange },
  { key: "competitors", label: "Konkurrenz", icon: Swords },
  { key: "pages", label: "Seiten", icon: FileText },
  { key: "tasks", label: "Aufgaben", icon: ListTodo },
  { key: "autopilot", label: "Automatik", icon: Bot },
] as const satisfies ReadonlyArray<{ key: string; label: string; icon: LucideIcon }>;

export type SeoTab = (typeof SEO_TABS)[number]["key"];

/** Unteransichten von „Rankings“. */
export type RankingsView = "rankings" | "queries" | "research";

export type SeoNavigate = (tab: SeoTab, options?: { filter?: SeoKeywordFilter; view?: RankingsView; rankingFilter?: RankingFilter }) => void;

/** Alte Links (frühere Tabs) landen im passenden neuen Bereich. */
const LEGACY_TABS: Record<string, SeoTab> = { chances: "tasks", maps: "competitors", history: "weekly", keywords: "rankings", analysis: "competitors" };

export function parseSeoTab(value: string | null): SeoTab {
  if (SEO_TABS.some((tab) => tab.key === value)) return value as SeoTab;
  return (value && LEGACY_TABS[value]) || "overview";
}

export default function SeoTabs({ active, badges, onSelect }: { active: SeoTab; badges?: Partial<Record<SeoTab, string>>; onSelect: (tab: SeoTab) => void }) {
  return (
    <nav aria-label='Bereiche des SEO-Centers' className='sticky top-0 z-10 -mx-1 overflow-x-auto bg-slate-50/95 px-1 py-2 backdrop-blur'>
      <ul className='flex min-w-max gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-sm'>
        {SEO_TABS.map(({ key, label, icon: Icon }) => (
          <li key={key}>
            <button
              type='button'
              aria-current={active === key ? "page" : undefined}
              onClick={() => onSelect(key)}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${
                active === key ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}>
              <Icon className='h-4 w-4' />
              {label}
              {badges?.[key] && (
                <span className={`rounded-full px-2 py-0.5 text-xs ${active === key ? "bg-white/20" : "bg-slate-100 text-slate-700"}`}>{badges[key]}</span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
