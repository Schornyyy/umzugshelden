import type { Metadata } from "next";

import { SITE_URL } from "@/lib/structuredData";

export type ShareImage = { url: string; alt: string };

/** Vorschaubild für Seiten ohne eigenes Bild (Transporter der Umzugshelden). */
export const DEFAULT_SHARE_IMAGE: ShareImage = {
  url: "/images/Umzugsunternhemen_olpe.png",
  alt: "Transporter der Umzugshelden",
};

/**
 * Einheitliche Meta-Daten für eine öffentliche Seite: Titel, Beschreibung,
 * Canonical, Open Graph und Twitter-Karte mit denselben Texten und immer einem Bild.
 * `path` ist der Pfad ab der Domain, z. B. "/kontakt".
 */
export function pageMetadata(input: {
  path: string;
  title: string;
  description: string;
  image?: ShareImage | null;
  type?: "website" | "article";
  keywords?: string[];
}): Metadata {
  const url = new URL(input.path, SITE_URL).toString();
  const image = input.image?.url ? input.image : DEFAULT_SHARE_IMAGE;
  return {
    title: input.title,
    description: input.description,
    ...(input.keywords?.length ? { keywords: input.keywords } : {}),
    alternates: { canonical: url },
    openGraph: {
      title: input.title,
      description: input.description,
      url,
      siteName: "Umzugshelden",
      locale: "de_DE",
      type: input.type ?? "website",
      images: [{ url: image.url, alt: image.alt }],
    },
    twitter: {
      card: "summary_large_image",
      title: input.title,
      description: input.description,
      images: [image.url],
    },
  };
}
