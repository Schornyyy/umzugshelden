import { indexEvents } from "@/lib/seoIndexStatus";
import "server-only";

import type { DocumentData } from "firebase-admin/firestore";
import { isContentPath, isTemplatePath } from "@/lib/contentPages";
import { getAdminDatabase } from "@/lib/firebaseAdmin";
import { fromJson } from "@/lib/firestoreJson";
import { applyWrite, historicVersion, saveHistoricVersions, templatePages, VERSION_COLLECTION } from "@/lib/pageVersions";
import { SEO_AUDIT_COLLECTION } from "@/lib/seoCenterAudit";
import { listSeoPages } from "@/lib/seoCenterPages";
import { addEvents, type NewEvent } from "@/lib/seoEvents";
import { isMoneyPage } from "@/lib/seoIntent";
import { appendSnapshot, saveSerpHistory, serpEvents, snapshotOf } from "@/lib/seoSerpHistory";
import type { SerpSnapshot } from "@/lib/seoSerpDiff";
import type { SeoMoneyLoopChange } from "@/types/seo/SeoMoneyLoop";

/**
 * Alte Protokolle (KI-Umbauten, MCP/Skripte, Money-Loop) als historische Ereignisse übernehmen und
 * den Top-5-Verlauf aus vorhandenen Analysen füllen. Ohne `write` wird nur gezählt (Trockenlauf).
 * Feste IDs: mehrfaches Ausführen legt nichts doppelt an.
 */

type Change = Parameters<typeof historicVersion>[0];

const own = (ownerId: string, documentPath: string, data: DocumentData | null) =>
  String(data?.ownerId ?? "") === ownerId || (!data?.ownerId && (documentPath.split("/")[1]?.startsWith(ownerId) || documentPath.split("/")[0].endsWith("_umzugshelden")));

async function mcpChanges(ownerId: string) {
  const database = getAdminDatabase();
  const snapshot = await database.collection("mcp_umzugshelden_audit").get();
  const changes: Change[] = [];
  const events: NewEvent[] = [];
  for (const document of snapshot.docs) {
    const entry = document.data();
    const documentPath = String(entry.path ?? "");
    const script = String(entry.clientId) === "claude-code-cli";
    const context = {
      trigger: script ? ("skript" as const) : ("mcp" as const),
      actor: script ? "Skript (Claude Code)" : `Claude (MCP) für ${String(entry.email ?? "")}`,
      reason: `${String(entry.tool)} (aus dem Änderungsprotokoll übernommen)`,
    };
    if (entry.tool === "seo_set_keyword" && documentPath.startsWith("seoCenterPages/") && entry.before?.ownerId === ownerId) {
      events.push({ key: [document.id], paths: [String(entry.before.path)], at: Number(entry.at), type: "automatik", title: "Ziel-Keyword geändert", detail: `„${entry.before.keyword}“ → „${entry.change?.keyword}“`, source: context.actor });
      continue;
    }
    // Nur die generischen Schreibwerkzeuge: neuere SEO-Werkzeuge versionieren selbst
    if (!isContentPath(documentPath) || !/^(firestore_|undo_change)/u.test(String(entry.tool))) continue;
    const before = entry.before ? (fromJson(entry.before, database) as DocumentData) : null;
    const data = entry.change ? (fromJson(entry.change, database) as DocumentData) : null;
    const reference = database.doc(documentPath);
    const tool = String(entry.tool);
    // Alter Stand + protokollierte Änderung = neuer Stand
    const next = !data
      ? null
      : tool === "firestore_update"
        ? applyWrite(before, { kind: "update", reference, data })
        : tool.startsWith("firestore_set")
          ? applyWrite(before, { kind: "set", reference, data, merge: tool.includes("merge") })
          : null;
    if (!own(ownerId, documentPath, before ?? next)) continue;
    changes.push({ id: `legacy-mcp-${document.id}`, ownerId, documentPath, at: Number(entry.at), context, existed: entry.existed !== false, before, next, keepNext: true, legacy: "mcp_umzugshelden_audit" });
  }
  return { changes, events };
}

async function rewriteChanges(ownerId: string, loop: SeoMoneyLoopChange[], others: Change[]) {
  const database = getAdminDatabase();
  const snapshot = await database.collection("seoCenterRewrites").where("ownerId", "==", ownerId).get();
  const backups = snapshot.docs
    .map((document) => ({ id: document.id, ...document.data() }) as { id: string; pageId: string; documentPath: string; existed: boolean; data: DocumentData | null; createdAt: number })
    .filter((backup) => isContentPath(backup.documentPath))
    .sort((left, right) => left.createdAt - right.createdAt);
  // Stand nach einem Umbau = nächster bekannter alter Stand desselben Dokuments, sonst der heutige
  const later = new Map<string, Array<{ at: number; before: DocumentData | null }>>();
  for (const state of [...backups.map((backup) => ({ path: backup.documentPath, at: backup.createdAt, before: backup.data })), ...others.map((change) => ({ path: change.documentPath, at: change.at, before: change.before }))]) {
    later.set(state.path, [...(later.get(state.path) ?? []), { at: state.at, before: state.before }]);
  }
  const paths = [...new Set(backups.map((backup) => backup.documentPath))];
  const current = new Map<string, DocumentData | null>();
  for (let offset = 0; offset < paths.length; offset += 100) {
    const documents = await database.getAll(...paths.slice(offset, offset + 100).map((path) => database.doc(path)));
    documents.forEach((document) => current.set(document.ref.path, document.data() ?? null));
  }
  return backups.map((backup): Change => {
    const next = (later.get(backup.documentPath) ?? []).filter((state) => state.at > backup.createdAt).sort((left, right) => left.at - right.at)[0];
    const fromLoop = loop.some((change) => change.pageId === backup.pageId && backup.createdAt >= change.startedAt && backup.createdAt - change.startedAt < 2 * 86_400_000);
    return {
      id: `legacy-rewrite-${backup.id}`,
      ownerId,
      documentPath: backup.documentPath,
      at: backup.createdAt,
      context: { trigger: fromLoop ? "money-loop" : "seo-center", actor: fromLoop ? "Money-Page-Automatik" : "SEO-Center", reason: "KI-Umbau (aus den Sicherungen übernommen)" },
      existed: backup.existed,
      before: backup.existed ? backup.data : null,
      next: next ? next.before : current.get(backup.documentPath) ?? null,
      keepNext: false,
      legacy: "seoCenterRewrites",
    };
  });
}

function loopEvents(loop: SeoMoneyLoopChange[]): NewEvent[] {
  return loop.map((change) => ({
    key: [change.pageId, change.startedAt],
    paths: [change.path],
    at: change.startedAt,
    type: "automatik" as const,
    title: "Money-Page-Automatik: Seite zur Überarbeitung ausgewählt",
    detail: `${change.reason}. Ergebnis: ${change.detail ?? change.verdict}`.slice(0, 600),
    source: "Money-Page-Automatik",
  }));
}

/** Top-5-Verlauf aus den gespeicherten Analysen (keine neuen Abfragen). */
async function serpFromAudits(ownerId: string, write: boolean) {
  const database = getAdminDatabase();
  const pages = new Map((await listSeoPages(ownerId)).filter((page) => page.inSitemap && isMoneyPage(page)).map((page) => [page.id, page]));
  const audits = await database.collection(SEO_AUDIT_COLLECTION).where("ownerId", "==", ownerId).select("pageId", "createdAt", "keyword", "ownRank", "serp", "serpFeatures").get();
  const byPage = new Map<string, SerpSnapshot[]>();
  for (const audit of audits.docs) {
    const page = pages.get(String(audit.get("pageId")));
    const results = audit.get("serp");
    if (!page || !Array.isArray(results) || !results.length) continue;
    const snapshot = snapshotOf(String(audit.get("keyword")), { ownRank: audit.get("ownRank") ?? null, results, features: audit.get("serpFeatures") ?? [] }, Number(audit.get("createdAt")));
    byPage.set(page.id, [...(byPage.get(page.id) ?? []), snapshot]);
  }
  const events: NewEvent[] = [];
  let snapshots = 0;
  const histories: Array<Parameters<typeof saveSerpHistory>[0]> = [];
  for (const [pageId, list] of byPage) {
    const page = pages.get(pageId)!;
    let stored: SerpSnapshot[] = [];
    for (const next of list.sort((left, right) => left.at - right.at)) {
      const appended = appendSnapshot(stored, next);
      if (!appended) continue;
      stored = appended.snapshots;
      events.push(...serpEvents(page, next, appended.changes));
    }
    snapshots += stored.length;
    histories.push({ ownerId, pageId, path: page.path, snapshots: stored });
  }
  if (write) {
    for (let offset = 0; offset < histories.length; offset += 25) await Promise.all(histories.slice(offset, offset + 25).map(saveSerpHistory));
    await addEvents(ownerId, events);
  }
  return { pages: histories.length, snapshots, events: events.length };
}

export async function importLegacyHistory(ownerId: string, options: { write: boolean }) {
  const loopDocument = await getAdminDatabase().collection("seoMoneyLoop").doc(ownerId).get();
  const loop = (loopDocument.get("changes") as SeoMoneyLoopChange[] | undefined) ?? [];
  const mcp = await mcpChanges(ownerId);
  const rewrites = await rewriteChanges(ownerId, loop, mcp.changes);
  // Was schon beim Schreiben versioniert wurde, nicht ein zweites Mal übernehmen (Lauf nach dem Deploy)
  const versioned = await getAdminDatabase().collection(VERSION_COLLECTION).where("ownerId", "==", ownerId).select("documentPath", "at", "legacy").get();
  const recorded = new Map<string, number[]>();
  for (const document of versioned.docs) {
    if (document.get("legacy")) continue;
    const path = String(document.get("documentPath"));
    recorded.set(path, [...(recorded.get(path) ?? []), Number(document.get("at"))]);
  }
  const unrecorded = (change: Change) => !(recorded.get(change.documentPath) ?? []).some((at) => Math.abs(at - change.at) < 60_000);
  const mcpNew = mcp.changes.filter(unrecorded);
  const rewritesNew = rewrites.filter(unrecorded);
  const all = [...mcpNew, ...rewritesNew];

  // Vorlagenänderungen erscheinen bei allen Seiten, die die Vorlage erben
  const inheriting = new Map<string, string[]>();
  for (const change of all.filter((entry) => isTemplatePath(entry.documentPath))) {
    if (!inheriting.has(change.documentPath)) inheriting.set(change.documentPath, await templatePages(ownerId, change.documentPath, change.before ?? change.next));
  }
  const entries = all.map((change) => historicVersion({ ...change, inheriting: inheriting.get(change.documentPath) }));
  const events = [...mcp.events, ...loopEvents(loop)];
  if (options.write) {
    await saveHistoricVersions(entries);
    await addEvents(ownerId, events);
  }
  // Schon gespeicherte Google-Besuche: die aktuelle Fassung wurde an diesem Tag gelesen
  const read = (await listSeoPages(ownerId)).filter((page) => page.inSitemap && page.index).flatMap((page) => indexEvents({ path: page.path, index: undefined }, page.index!));
  if (options.write) await addEvents(ownerId, read);
  const serp = await serpFromAudits(ownerId, options.write);
  return {
    geschrieben: options.write,
    versionenAusProtokoll: mcpNew.length,
    versionenAusUmbauten: rewritesNew.length,
    schonVersioniert: mcp.changes.length + rewrites.length - all.length,
    davonWiederherstellbar: entries.filter((entry) => entry.version.restorable).length,
    weitereEreignisse: events.length,
    googleHatGelesen: read.length,
    top5: serp,
    stichprobe: entries
      .filter((entry) => /siegen/u.test(entry.version.path) && entry.version.at >= Date.parse("2026-12-21") && entry.version.at < Date.parse("2026-12-22"))
      .map((entry) => `${new Date(entry.version.at).toISOString().slice(0, 16)} ${entry.version.path} [${entry.version.trigger}] ${entry.version.summary.text}`),
  };
}
