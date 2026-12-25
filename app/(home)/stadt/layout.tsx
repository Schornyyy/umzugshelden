import type { Metadata } from "next";

import { pageMetadata } from "@/lib/pageMetadata";

// Die Städteübersicht ist eine Client-Komponente, daher stehen ihre Meta-Daten hier.
// Stadt- und Leistungsseiten setzen Titel, Beschreibung, Canonical und Robots selbst.
export const metadata: Metadata = {
  ...pageMetadata({
    path: "/stadt",
    title: "Umzugsservice in Ihrer Stadt | Umzugshelden",
    description:
      "Umzug, Entrümpelung, Seniorenumzug, Möbelmontage und Anstricharbeiten im Kreis Olpe und Umgebung – wählen Sie Ihren Ort und sehen Sie, was wir dort anbieten.",
  }),
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
};

export default function StadtLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
