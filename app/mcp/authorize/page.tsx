import { Suspense } from "react";
import type { Metadata } from "next";
import AuthorizeClient from "./AuthorizeClient";

export const metadata: Metadata = { title: "Claude verbinden | Umzugshelden", robots: { index: false, follow: false } };

/** OAuth-Freigabe für den MCP-Zugang (claude.ai „Benutzerdefinierter Connector“) */
export default function McpAuthorizePage() {
  return (
    <Suspense fallback={null}>
      <AuthorizeClient />
    </Suspense>
  );
}
