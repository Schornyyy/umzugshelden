/**
 * Wartung des SEO-Verlaufs von Hand (dieselben Funktionen wie im Cron):
 *   npx tsx -r ./scripts/serverOnlyStub.cjs scripts/seo-verlauf.ts <befehl> [--schreiben]
 * Befehle: archiv-vorschau, archiv, status, altdaten, deploys, auswertung
 * altdaten und deploys ohne --schreiben sind Trockenläufe (Zählung und Stichprobe).
 */
import { execFileSync } from "node:child_process";
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd(), true);

const commands: Record<string, (ownerId: string, write: boolean) => Promise<unknown>> = {
  "archiv-vorschau": async (ownerId) => (await import("../lib/seoGscArchive")).previewBackfill(ownerId),
  archiv: async (ownerId) => (await import("../lib/seoGscArchive")).runArchiveStep(ownerId, Date.now() + 100_000),
  status: async (ownerId) => (await import("../lib/seoGscArchive")).readArchiveStatus(ownerId),
  altdaten: async (ownerId, write) => (await import("../lib/seoLegacyImport")).importLegacyHistory(ownerId, { write }),
  deploys: (ownerId, write) => backfillDeploys(ownerId, write),
  auswertung: async (ownerId) => (await import("../lib/seoHistoryAnalysis")).computeHistory(ownerId),
};

/** Frühere Veröffentlichungen aus der Git-Historie nachtragen (seit Beginn des Archivs). */
async function backfillDeploys(ownerId: string, write: boolean) {
  const { pathsOfFiles } = await import("../lib/seoDeploys");
  const log = execFileSync("git", ["-c", "core.quotepath=off", "log", "main", "--since=2026-07-27", "--name-only", "--format=%x01%H%x02%ct%x02%s"], { encoding: "utf8", maxBuffer: 20_000_000 });
  const events = log.split("\u0001").filter(Boolean).flatMap((block) => {
    const [head, ...files] = block.trim().split("\n");
    const [commit, seconds, subject] = head.split("\u0002");
    const paths = pathsOfFiles(files.filter(Boolean));
    return paths.length
      ? [{ key: [commit], paths, at: Number(seconds) * 1_000, type: "deploy" as const, title: "Code geändert", detail: `${commit.slice(0, 7)}: ${subject}`.slice(0, 250), source: "Git-Historie" }]
      : [];
  });
  if (write) await (await import("../lib/seoEvents")).addEvents(ownerId, events);
  return { geschrieben: write, ereignisse: events.length, seitenbezogen: events.filter((event) => event.paths[0] !== "*").length, stichprobe: events.slice(0, 5).map((event) => `${event.paths.join(",")} ${event.detail}`) };
}

async function main() {
  const [name, ...flags] = process.argv.slice(2);
  const ownerId = process.env.NEXT_PUBLIC_OWNERID?.trim();
  if (!ownerId) throw new Error("NEXT_PUBLIC_OWNERID ist nicht konfiguriert.");
  if (!commands[name]) throw new Error(`Befehle: ${Object.keys(commands).join(", ")}`);
  console.log(JSON.stringify(await commands[name](ownerId, flags.includes("--schreiben")), null, 1));
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
