import "server-only";

import { addEvents } from "@/lib/seoEvents";

/** Jeder Deploy als Ereignis. Welche Dateien sich geändert haben, ist zur Laufzeit nicht bekannt. */
export async function recordRuntimeDeploy(ownerId: string, now = Date.now()) {
  const commit = process.env.VERCEL_GIT_COMMIT_SHA?.trim();
  if (!commit || process.env.VERCEL_ENV !== "production") return false;
  await addEvents(ownerId, [
    {
      // gleiche Kennung wie beim Nachtragen aus der Git-Historie – dort sind die Seiten bekannt
      key: [commit],
      paths: ["*"],
      at: now,
      type: "deploy",
      title: "Website neu veröffentlicht",
      detail: `${commit.slice(0, 7)}: ${(process.env.VERCEL_GIT_COMMIT_MESSAGE ?? "").split("\n")[0].slice(0, 200)}`,
      source: "Deploy",
    },
  ]);
  return true;
}

/** Statische Seiten, die sich aus den geänderten Dateien sicher ableiten lassen; sonst `*`. */
export function pathsOfFiles(files: string[]) {
  const relevant = files.filter((file) => /^(app|components|lib|statics|next\.config)/u.test(file) && !/\.test\.|^app\/(\(loggedin\)|api)\//u.test(file) && !/^lib\/(seo|b2b|crm|knowledge|mcp)/u.test(file));
  if (!relevant.length) return [];
  const pages = relevant.map((file) => /^app\/\(home\)\/(?:([^/([]+)\/)?page\.tsx$/u.exec(file));
  return pages.every(Boolean) ? [...new Set(pages.map((match) => `/${match![1] ?? ""}`))] : ["*"];
}
