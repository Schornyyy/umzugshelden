import "server-only";

import type { DocumentData } from "firebase-admin/firestore";
import { normalizePagePath } from "@/lib/contentPages";
import { readDataForSeoUsage } from "@/lib/dataForSeoBudget";
import { getAdminDatabase } from "@/lib/firebaseAdmin";
import { diffPages } from "@/lib/pageDiff";
import { getVersion, restoreVersion, VERSION_COLLECTION } from "@/lib/pageVersions";
import { listSeoPages } from "@/lib/seoCenterPages";
import { listPageEvents, listRecentEvents } from "@/lib/seoEvents";
import { addDays, isoDay, isProvisional, lastFullDay } from "@/lib/seoGscData";
import { loadPageArchive, readArchiveStatus } from "@/lib/seoGscArchive";
import { berlinDay, computePage, readOverview, readPageAnalysis, readTaskStates } from "@/lib/seoHistoryAnalysis";
import { isMoneyPage } from "@/lib/seoIntent";
import { TODAY_LIMIT, todayTasks } from "@/lib/seoTasks";
import type { HistoryOverviewView, OverviewRow, PageHistoryView, PageVersionMeta, VersionComparison } from "@/types/seo/SeoHistory";

/** Lesesicht des SEO-Verlaufs – genutzt von der Oberfläche (Server Actions) und vom MCP. */

export async function getHistoryOverview(ownerId: string): Promise<HistoryOverviewView> {
  const [overview, states, events, archive, usage] = await Promise.all([
    readOverview(ownerId),
    readTaskStates(ownerId),
    listRecentEvents(ownerId, Date.now() - 14 * 86_400_000),
    readArchiveStatus(ownerId),
    readDataForSeoUsage(ownerId, { fresh: true }),
  ]);
  const withTask = (overview?.rows ?? []).filter((row): row is OverviewRow & { task: NonNullable<OverviewRow["task"]> } => Boolean(row.task));
  const open = todayTasks(withTask, states, Date.now(), Infinity);
  return {
    overview,
    today: open.slice(0, TODAY_LIMIT),
    tasks: open,
    events: events.slice(0, 150),
    archive: archive
      ? { firstDate: archive.firstDate ?? null, lastDate: archive.lastDate ?? null, pendingMonths: archive.pendingMonths?.length ?? 0, errors: (archive.errors ?? []).map(String).slice(-3) }
      : null,
    usage,
  };
}

async function findPage(ownerId: string, pageIdOrPath: string) {
  const pages = await listSeoPages(ownerId);
  const path = pageIdOrPath.startsWith("/") || pageIdOrPath.startsWith("http") ? normalizePagePath(pageIdOrPath) : null;
  const page = pages.find((entry) => (path ? normalizePagePath(entry.path) === path : entry.id === pageIdOrPath));
  if (!page) throw new Error("Seite nicht gefunden.");
  return page;
}

async function versionsOfPath(ownerId: string, path: string): Promise<PageVersionMeta[]> {
  const snapshot = await getAdminDatabase()
    .collection(VERSION_COLLECTION)
    .where("path", "==", path)
    .select("id", "ownerId", "path", "documentPath", "at", "trigger", "actor", "reason", "existed", "summary", "restorable", "legacy")
    .get();
  return snapshot.docs
    .map((document) => document.data() as PageVersionMeta)
    .filter((version) => version.ownerId === ownerId)
    .sort((left, right) => right.at - left.at)
    .slice(0, 100);
}

export async function getPageHistory(ownerId: string, pageIdOrPath: string): Promise<PageHistoryView> {
  const page = await findPage(ownerId, pageIdOrPath);
  const path = normalizePagePath(page.path);
  const today = isoDay(Date.now());
  const from = addDays(today, -365);
  const [analysis, archive, events, versions, states] = await Promise.all([
    readPageAnalysis(ownerId, page.id),
    loadPageArchive(ownerId, path, from, today),
    listPageEvents(ownerId, page.path, Date.parse(from)),
    versionsOfPath(ownerId, page.path),
    readTaskStates(ownerId),
  ]);
  const dates = Object.keys(archive.site.days).sort();
  const days: PageHistoryView["days"] = [];
  // Tage ohne Impressionen der Seite sind echte Nullen (die Website hat an dem Tag Daten)
  for (let date = dates[0]; date && date <= dates.at(-1)!; date = addDays(date, 1)) {
    const value = archive.page.days[date];
    days.push({ date, clicks: value?.[0] ?? 0, impressions: value?.[1] ?? 0, position: value?.[1] ? value[3] : null, provisional: isProvisional(date) });
  }
  const change = events.find((event) => event.type === "aenderung" || event.type === "vorlage");
  return {
    pageId: page.id,
    path: page.path,
    url: page.url,
    keyword: page.keyword,
    money: isMoneyPage(page),
    analysis,
    days,
    events: events.slice(0, 200),
    versions,
    lastChange: analysis?.sinceChange?.readDate ?? (change ? berlinDay(change.at) : null),
    taskState: states[page.id] ?? null,
  };
}

type Version = Awaited<ReturnType<typeof getVersion>>;

/** Stand nach einer Änderung: gespeichert, sonst der Stand vor der nächsten, sonst der heutige. */
async function stateAfter(ownerId: string, version: Version): Promise<DocumentData | null> {
  if (version.hasAfter) return version.after;
  const snapshot = await getAdminDatabase().collection(VERSION_COLLECTION).where("documentPath", "==", version.meta.documentPath).select("id", "ownerId", "at").get();
  const next = snapshot.docs
    .filter((document) => document.get("ownerId") === ownerId && document.get("at") > version.meta.at)
    .sort((left, right) => left.get("at") - right.get("at"))[0];
  if (next) return (await getVersion(ownerId, next.id)).before;
  return (await getAdminDatabase().doc(version.meta.documentPath).get()).data() ?? null;
}

const label = (at: number) => new Date(at).toLocaleString("de-DE", { timeZone: "Europe/Berlin", dateStyle: "medium", timeStyle: "short" });

/**
 * Ohne `otherId`: was diese Änderung bewirkt hat (vorher → nachher).
 * `otherId = "heute"`: Stand vor der Änderung gegenüber heute. Sonst: Stände nach zwei Änderungen.
 */
export async function compareVersions(ownerId: string, versionId: string, otherId?: string): Promise<VersionComparison> {
  const version = await getVersion(ownerId, versionId);
  if (!otherId) {
    return { fromLabel: `Vor der Änderung vom ${label(version.meta.at)}`, toLabel: "Nach der Änderung", diff: diffPages(version.before, await stateAfter(ownerId, version)) };
  }
  if (otherId === "heute") {
    const current = (await getAdminDatabase().doc(version.meta.documentPath).get()).data() ?? null;
    return { fromLabel: `Vor der Änderung vom ${label(version.meta.at)}`, toLabel: "Heute", diff: diffPages(version.before, current) };
  }
  const other = await getVersion(ownerId, otherId);
  if (other.meta.documentPath !== version.meta.documentPath) throw new Error("Die Versionen gehören zu verschiedenen Seiten.");
  const [older, newer] = [version, other].sort((left, right) => left.meta.at - right.meta.at);
  const [from, to] = await Promise.all([stateAfter(ownerId, older), stateAfter(ownerId, newer)]);
  return { fromLabel: `Stand vom ${label(older.meta.at)}`, toLabel: `Stand vom ${label(newer.meta.at)}`, diff: diffPages(from, to) };
}

/** Wiederherstellen und die Seite gleich neu auswerten. */
export async function restorePageVersion(ownerId: string, versionId: string, actor: string) {
  const version = await getVersion(ownerId, versionId);
  if (!version.meta.restorable) throw new Error("Für diese Version ist kein alter Stand gespeichert.");
  const restored = await restoreVersion(ownerId, versionId, "before", actor);
  const page = (await listSeoPages(ownerId)).find((entry) => entry.path === restored.path);
  if (page) await computePage(ownerId, page.id).catch((error: unknown) => console.warn("Verlauf nach Wiederherstellen nicht neu berechnet", error));
  return { path: restored.path, documentPath: restored.documentPath, newVersionId: restored.version?.id ?? null, end: lastFullDay() };
}
