import type { Metadata } from "next";

import { pageMetadata } from "@/lib/pageMetadata";

export const metadata: Metadata = pageMetadata({
  path: "/datenschutz",
  title: "Datenschutzerklärung | Umzugshelden",
  description:
    "Datenschutzerklärung der Umzugshelden: welche Daten wir erheben, wofür wir sie verarbeiten und welche Rechte Sie nach der DSGVO haben.",
});

export default function DatenschutzLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
