import type { ReactNode } from "react";

/** Server-Actions des SEO-Centers (Plan erstellen, Analysen, Ranking-Prüfung) brauchen bis zu ~60 s. */
export const maxDuration = 120;

export default function SeoLayout({ children }: { children: ReactNode }) {
  return children;
}
