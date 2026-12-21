import "server-only";

/**
 * Werkzeuge des MCP-Servers (Claude) – Aufruf nur über app/api/mcp/route.ts nach OAuth-Prüfung.
 *
 * Lesen: Doku (Datenmodell), Anfragen, Blog, SEO-Center, Search Console, Autopilot, Firestore-Abfragen.
 * Schreiben: Firestore setzen/ändern/löschen, SEO-Keywords, Autopilot starten/stoppen/fortsetzen,
 *   KI-Umbau rückgängig machen, Seiten neu erzeugen (Cache).
 *   Jede Firestore-Änderung landet mit dem vorherigen Stand in mcp_umzugshelden_audit und ist mit undo_change umkehrbar.
 *
 * Das Firebase-Projekt teilen sich mehrere Plattformen: Zugriff nur auf die Sammlungen von Umzugshelden (ALLOWED).
 */
import { FieldValue, GeoPoint, Timestamp, type DocumentData, type Query, type WhereFilterOp } from "firebase-admin/firestore";
import { getAdminDatabase } from "@/lib/firebaseAdmin";
import { revalidateSafely } from "@/lib/seoPageTarget";
import { DEFAULT_AUTOPILOT_SETTINGS, type SeoAutopilotSettings } from "@/types/seo/SeoAutopilot";

export type ToolContext = { email: string; clientId: string };
type Json = Record<string, unknown>;
export type ToolDefinition = {
  name: string;
  title: string;
  description: string;
  inputSchema: Json;
  annotations: { readOnlyHint?: boolean; destructiveHint?: boolean; idempotentHint?: boolean; openWorldHint?: boolean };
  run: (args: Json, context: ToolContext) => Promise<unknown>;
};

export class ToolError extends Error {}

const AUDIT_COLLECTION = "mcp_umzugshelden_audit";
const ownerId = () => {
  const id = process.env.NEXT_PUBLIC_OWNERID?.trim();
  if (!id) throw new ToolError("NEXT_PUBLIC_OWNERID ist nicht gesetzt");
  return id;
};

/* ------------------------------ Firestore-Helfer ------------------------------ */

/** Sammlungen von Umzugshelden (alles mit Endung _umzugshelden plus diese gemeinsamen Namen). */
const ALLOWED = new Set([
  "b2b_research_runs",
  "blogGenerationProposals",
  "blogGenerationRotation",
  "blogGenerationWorkflows",
  "blogKeywordRegistry",
  "cityLandingPages",
  "cityLandingTemplates",
  "cityLocalizationRuns",
  "cityLocalizationSettings",
  "cityPages",
  "cityServiceGenerationJobs",
  "cityServiceOptimizationProposals",
  "cityServiceOptimizationStates",
  "cityServicePages",
  "cityServiceTemplates",
  "seoAnalyses",
  "seoAutopilot",
  "seoCenterAudits",
  "seoCenterMapsProfile",
  "seoCenterPages",
  "seoCenterPerformance",
  "seoCenterRewrites",
  "seoCenterRuns",
  "seoCenterSite",
  "seoLandingCampaigns",
]);

function checkPath(path: unknown, kind: "doc" | "collection"): string {
  const value = String(path ?? "").trim().replace(/^\/+|\/+$/gu, "");
  const parts = value.split("/");
  if (!value || parts.some((part) => !part || part === "." || part === ".." || part.length > 300)) throw new ToolError(`Ungültiger Pfad: ${value}`);
  if (kind === "doc" && parts.length % 2 !== 0) throw new ToolError(`Dokumentpfad braucht eine gerade Anzahl Segmente (Sammlung/Dokument): ${value}`);
  if (kind === "collection" && parts.length % 2 !== 1) throw new ToolError(`Sammlungspfad braucht eine ungerade Anzahl Segmente: ${value}`);
  if (!ALLOWED.has(parts[0]) && !parts[0].endsWith("_umzugshelden")) {
    throw new ToolError(`Sammlung „${parts[0]}“ gehört nicht zu Umzugshelden oder ist gesperrt. Siehe platform_docs.`);
  }
  return value;
}

/** Firestore → JSON (Zeitstempel als {"$timestamp": ISO}, damit sie beim Zurückschreiben erhalten bleiben). */
function toJson(value: unknown, depth = 0): unknown {
  if (depth > 20) return "[zu tief verschachtelt]";
  if (value instanceof Timestamp) return { $timestamp: value.toDate().toISOString() };
  if (value instanceof GeoPoint) return { $geopoint: [value.latitude, value.longitude] };
  if (Array.isArray(value)) return value.map((entry) => toJson(entry, depth + 1));
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    if ("path" in record && "firestore" in record) return { $ref: String(record.path) };
    return Object.fromEntries(Object.entries(record).map(([key, entry]) => [key, toJson(entry, depth + 1)]));
  }
  return value;
}

/** JSON → Firestore: {"$timestamp": ISO}, {"$serverTimestamp": true}, {"$delete": true}, {"$geopoint": [lat, lng]}. */
function fromJson(value: unknown, depth = 0): unknown {
  if (depth > 20) throw new ToolError("Daten zu tief verschachtelt");
  if (Array.isArray(value)) return value.map((entry) => fromJson(entry, depth + 1));
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (typeof record.$timestamp === "string") {
      const time = Date.parse(record.$timestamp);
      if (Number.isNaN(time)) throw new ToolError(`Ungültiges Datum: ${record.$timestamp}`);
      return Timestamp.fromMillis(time);
    }
    if (record.$serverTimestamp === true) return FieldValue.serverTimestamp();
    if (record.$delete === true) return FieldValue.delete();
    if (Array.isArray(record.$geopoint)) return new GeoPoint(Number(record.$geopoint[0]), Number(record.$geopoint[1]));
    return Object.fromEntries(Object.entries(record).map(([key, entry]) => [key, fromJson(entry, depth + 1)]));
  }
  return value;
}

const documentOut = (id: string, path: string, data: unknown) => ({ id, path, data: toJson(data) });

async function audit(context: ToolContext, tool: string, path: string, before: unknown, change: unknown): Promise<string> {
  const reference = getAdminDatabase().collection(AUDIT_COLLECTION).doc();
  await reference.set({
    id: reference.id,
    at: Date.now(),
    email: context.email,
    clientId: context.clientId,
    tool,
    path,
    existed: before !== null,
    before: before === null ? null : toJson(before),
    change: toJson(change) ?? null,
    undone: false,
  });
  return reference.id;
}

const OPERATORS: WhereFilterOp[] = ["==", "!=", "<", "<=", ">", ">=", "array-contains", "array-contains-any", "in", "not-in"];

function applyFilters(base: Query, args: Json): Query {
  let query = base;
  for (const filter of (Array.isArray(args.where) ? (args.where as Json[]) : []).slice(0, 10)) {
    const operator = String(filter.op ?? "==") as WhereFilterOp;
    if (!OPERATORS.includes(operator)) throw new ToolError(`Operator nicht erlaubt: ${operator}`);
    query = query.where(String(filter.field), operator, fromJson(filter.value));
  }
  if (args.orderBy) query = query.orderBy(String(args.orderBy), args.direction === "asc" ? "asc" : "desc");
  return query;
}

const clampLimit = (value: unknown, fallback = 50, max = 500) => Math.max(1, Math.min(max, Math.round(Number(value) || fallback)));

/* --------------------------------- Schemas --------------------------------- */

const S = {
  str: (description: string) => ({ type: "string", description }),
  num: (description: string) => ({ type: "number", description }),
  bool: (description: string) => ({ type: "boolean", description }),
  obj: (properties: Json, required: string[] = []) => ({ type: "object", properties, required, additionalProperties: false }),
};
const WHERE = {
  type: "array",
  description: 'Filter, z. B. [{"field":"pageType","op":"==","value":"blog"}]. Operatoren: == != < <= > >= array-contains array-contains-any in not-in. Datum als {"$timestamp":"ISO"}.',
  items: S.obj({ field: S.str("Feldname (Punkt für verschachtelte Felder)"), op: S.str("Operator"), value: { description: "Wert" } }, ["field", "value"]),
};
const READ = { readOnlyHint: true, openWorldHint: false };
const WRITE = { destructiveHint: false, idempotentHint: true, openWorldHint: false };

/* -------------------------------- Werkzeuge -------------------------------- */

export const TOOLS: ToolDefinition[] = [
  {
    name: "platform_docs",
    title: "Plattform-Dokumentation",
    description: "Datenmodell (Firestore-Sammlungen und wichtige Felder), Seitentypen, SEO-Center, Autopilot und Blog-Pipeline von Umzugshelden. Zuerst lesen.",
    inputSchema: S.obj({}),
    annotations: READ,
    run: async () => (await import("@/lib/mcp/platformDocs")).PLATFORM_DOCS,
  },
  {
    name: "list_requests",
    title: "Kundenanfragen",
    description: "Neueste Kundenanfragen (requests_umzugshelden) mit Kontakt, Leistung, Adressen, Status.",
    inputSchema: S.obj({ limit: S.num("max. Anzahl (Standard 30, max. 200)") }),
    annotations: READ,
    run: async (args) => {
      const snapshot = await getAdminDatabase().collection("requests_umzugshelden").orderBy("createdAt", "desc").limit(clampLimit(args.limit, 30, 200)).get();
      return snapshot.docs.map((document) => documentOut(document.id, document.ref.path, document.data()));
    },
  },
  {
    name: "seo_pages",
    title: "SEO-Center: Seiten",
    description: "Seiten aus dem SEO-Center mit Ziel-Keyword, Score, Google-Platz, offenen Punkten und Search-Console-Werten (30 Tage). Filterbar nach Typ und Pfad.",
    inputSchema: S.obj({
      pageType: S.str("home | static | blog | stadt | stadt-service | seo-landing | projekt"),
      pathContains: S.str("nur Pfade, die diesen Text enthalten"),
      sortBy: S.str("impressions | clicks | score | rank (Standard impressions)"),
      limit: S.num("max. Seiten (Standard 100, max. 1000)"),
    }),
    annotations: READ,
    run: async (args) => {
      const pages = await (await import("@/lib/seoCenterPages")).listSeoPages(ownerId());
      const sortKey = String(args.sortBy ?? "impressions");
      const value = (page: (typeof pages)[number]) =>
        sortKey === "clicks" ? page.gsc?.clicks ?? 0 : sortKey === "score" ? -(page.score ?? 101) : sortKey === "rank" ? -(page.rank ?? 101) : page.gsc?.impressions ?? 0;
      const filtered = pages
        .filter((page) => (!args.pageType || page.pageType === args.pageType) && (!args.pathContains || page.path.includes(String(args.pathContains))))
        .sort((left, right) => value(right) - value(left));
      return {
        total: filtered.length,
        pages: filtered.slice(0, clampLimit(args.limit, 100, 1000)).map((page) => ({
          id: page.id,
          path: page.path,
          type: page.pageType,
          keyword: page.keyword,
          keywordSource: page.keywordSource,
          editable: page.editable,
          inSitemap: page.inSitemap,
          score: page.score,
          rank: page.rank,
          index: page.index ?? null,
          openIssues: page.openIssues,
          lastAuditId: page.lastAuditId,
          gsc: page.gsc ? { clicks: page.gsc.clicks, impressions: page.gsc.impressions, ctr: page.gsc.ctr, position: page.gsc.position } : null,
        })),
      };
    },
  },
  {
    name: "seo_summary",
    title: "SEO-Center: Gesamtanalyse",
    description: "Letzte Gesamtanalyse der Website: Ø-Score, häufigste Probleme, Google-Maps-Sichtbarkeit mit Gründen.",
    inputSchema: S.obj({}),
    annotations: READ,
    run: async () => (await import("@/lib/seoCenterRun")).readSeoSiteSummary(ownerId()),
  },
  {
    name: "seo_performance",
    title: "SEO: 30-Tage-Verlauf",
    description: "Google (Search Console: Klicks, Impressionen, CTR, Position je Tag) und Plattform-Score der letzten 30 Tage.",
    inputSchema: S.obj({ refresh: S.bool("Cache (6 h) ignorieren und neu laden") }),
    annotations: { ...READ, openWorldHint: true },
    run: async (args) => (await import("@/lib/seoCenterPerformance")).getSeoPerformance(ownerId(), { force: args.refresh === true }),
  },
  {
    name: "search_console_query",
    title: "Google Search Console abfragen",
    description: "Rohdaten aus der Search Console (umzugshelden.io): Klicks, Impressionen, CTR, Position nach Suchanfrage, Seite und/oder Datum.",
    inputSchema: S.obj({
      days: S.num("Zeitraum in Tagen (Standard 28, max. 480)"),
      dimensions: { type: "array", items: { type: "string", enum: ["query", "page", "date"] }, description: "Standard [\"query\"]" },
      page: S.str("nur diese URL (exakt, mit https://www.umzugshelden.io)"),
      limit: S.num("max. Zeilen (Standard 200, max. 5000)"),
    }),
    annotations: { ...READ, openWorldHint: true },
    run: async (args) => {
      const { lastDays, querySearchAnalytics } = await import("@/lib/searchConsole");
      const dimensions = (Array.isArray(args.dimensions) && args.dimensions.length ? args.dimensions : ["query"]).map(String) as Array<"query" | "page" | "date">;
      const rows = await querySearchAnalytics({
        ...lastDays(Math.max(1, Math.min(480, Number(args.days) || 28))),
        dimensions,
        rowLimit: clampLimit(args.limit, 200, 5000),
        ...(args.page ? { pageEquals: String(args.page) } : {}),
      });
      return { dimensions, rows };
    },
  },
  {
    name: "seo_autopilot_status",
    title: "SEO-Autopilot: Status und Protokoll",
    description: "Status, Phase, Einstellungen, Plan (Kannibalisierung, Kandidaten, Content-Lücken), Statistik und Protokoll des SEO-Autopiloten.",
    inputSchema: S.obj({}),
    annotations: READ,
    run: async () => {
      const { seoAutopilotReference, serializeSeoAutopilot } = await import("@/lib/seoAutopilot");
      const snapshot = await seoAutopilotReference(ownerId()).get();
      return snapshot.exists ? serializeSeoAutopilot(snapshot.data()!) : { status: "nie gestartet" };
    },
  },
  {
    name: "firestore_get",
    title: "Dokument lesen",
    description: 'Ein Firestore-Dokument lesen, z. B. blogPages_umzugshelden/{id} oder seoCenterPages/{id}. Zeitstempel erscheinen als {"$timestamp": ISO}.',
    inputSchema: S.obj({ path: S.str("Dokumentpfad: Sammlung/Dokument[/Untersammlung/Dokument]") }, ["path"]),
    annotations: READ,
    run: async (args) => {
      const path = checkPath(args.path, "doc");
      const snapshot = await getAdminDatabase().doc(path).get();
      return snapshot.exists ? documentOut(snapshot.id, path, snapshot.data()) : { path, exists: false };
    },
  },
  {
    name: "firestore_query",
    title: "Sammlung abfragen",
    description: "Dokumente einer Sammlung mit Filtern, Sortierung und Limit. Mehrere Filter auf verschiedene Felder oder Filter + Sortierung auf ein anderes Feld brauchen ggf. einen Index – dann einfacher filtern.",
    inputSchema: S.obj(
      {
        collection: S.str("Sammlungspfad, z. B. blogPages_umzugshelden"),
        where: WHERE,
        orderBy: S.str("Sortierfeld"),
        direction: S.str("asc oder desc (Standard desc)"),
        limit: S.num("max. Dokumente (Standard 50, max. 500)"),
        fields: { type: "array", items: { type: "string" }, description: "nur diese Felder liefern (spart Platz)" },
      },
      ["collection"],
    ),
    annotations: READ,
    run: async (args) => {
      const path = checkPath(args.collection, "collection");
      let query = applyFilters(getAdminDatabase().collection(path), args).limit(clampLimit(args.limit));
      if (Array.isArray(args.fields) && args.fields.length) query = query.select(...args.fields.map(String));
      const snapshot = await query.get();
      return { count: snapshot.size, docs: snapshot.docs.map((document) => documentOut(document.id, document.ref.path, document.data())) };
    },
  },
  {
    name: "firestore_count",
    title: "Dokumente zählen",
    description: "Anzahl der Dokumente einer Sammlung (optional mit Filtern), ohne sie zu laden.",
    inputSchema: S.obj({ collection: S.str("Sammlungspfad"), where: WHERE }, ["collection"]),
    annotations: READ,
    run: async (args) => {
      const path = checkPath(args.collection, "collection");
      const result = await applyFilters(getAdminDatabase().collection(path), { where: args.where }).count().get();
      return { collection: path, count: result.data().count };
    },
  },
  {
    name: "list_changes",
    title: "Änderungsprotokoll",
    description: "Die letzten Änderungen, die Claude über diesen Zugang gemacht hat – mit vorherigem Stand und ID zum Rückgängigmachen (undo_change).",
    inputSchema: S.obj({ limit: S.num("max. Einträge (Standard 30)") }),
    annotations: READ,
    run: async (args) => {
      const snapshot = await getAdminDatabase().collection(AUDIT_COLLECTION).orderBy("at", "desc").limit(clampLimit(args.limit, 30, 200)).get();
      return snapshot.docs.map((document) => document.data());
    },
  },

  /* ------------------------------- Schreiben ------------------------------- */
  {
    name: "firestore_update",
    title: "Felder ändern",
    description:
      'Einzelne Felder eines bestehenden Dokuments ändern (andere bleiben). Verschachtelt mit Punkt-Notation ("seo.title"). Sonderwerte: {"$timestamp":"ISO"}, {"$serverTimestamp":true}, {"$delete":true}. Protokolliert, mit undo_change umkehrbar. Öffentliche Seiten danach mit revalidate_pages neu erzeugen.',
    inputSchema: S.obj({ path: S.str("Dokumentpfad"), data: { type: "object", description: "Zu ändernde Felder" } }, ["path", "data"]),
    annotations: WRITE,
    run: async (args, context) => {
      const path = checkPath(args.path, "doc");
      if (!args.data || typeof args.data !== "object" || !Object.keys(args.data as Json).length) throw new ToolError("data fehlt");
      const reference = getAdminDatabase().doc(path);
      const before = await reference.get();
      if (!before.exists) throw new ToolError(`Dokument existiert nicht: ${path} (zum Anlegen firestore_set verwenden)`);
      await reference.update(fromJson(args.data) as DocumentData);
      return { ok: true, path, auditId: await audit(context, "firestore_update", path, before.data(), args.data) };
    },
  },
  {
    name: "firestore_set",
    title: "Dokument anlegen oder ersetzen",
    description:
      "Dokument anlegen oder komplett ersetzen (merge=false) bzw. Felder zusammenführen (merge=true). Mit Sammlungspfad statt Dokumentpfad wird eine neue ID erzeugt. Sonderwerte wie bei firestore_update. Protokolliert und umkehrbar.",
    inputSchema: S.obj(
      { path: S.str("Dokumentpfad oder Sammlungspfad (neue ID)"), data: { type: "object", description: "Dokumentdaten" }, merge: S.bool("true = nur angegebene Felder setzen (Standard false = ersetzen)") },
      ["path", "data"],
    ),
    annotations: { destructiveHint: true, idempotentHint: false, openWorldHint: false },
    run: async (args, context) => {
      const raw = String(args.path ?? "").replace(/^\/+|\/+$/gu, "");
      const database = getAdminDatabase();
      const reference = raw.split("/").length % 2 === 1 ? database.collection(checkPath(raw, "collection")).doc() : database.doc(checkPath(raw, "doc"));
      const before = await reference.get();
      await reference.set(fromJson(args.data) as DocumentData, { merge: args.merge === true });
      const auditId = await audit(context, args.merge ? "firestore_set(merge)" : "firestore_set", reference.path, before.exists ? before.data() : null, args.data);
      return { ok: true, path: reference.path, id: reference.id, created: !before.exists, auditId };
    },
  },
  {
    name: "firestore_delete",
    title: "Dokument löschen",
    description: "Ein Dokument löschen (Untersammlungen bleiben). Der vorherige Inhalt wird protokolliert und lässt sich mit undo_change wiederherstellen.",
    inputSchema: S.obj({ path: S.str("Dokumentpfad") }, ["path"]),
    annotations: { destructiveHint: true, idempotentHint: true, openWorldHint: false },
    run: async (args, context) => {
      const path = checkPath(args.path, "doc");
      const reference = getAdminDatabase().doc(path);
      const before = await reference.get();
      if (!before.exists) return { ok: true, path, existed: false };
      const auditId = await audit(context, "firestore_delete", path, before.data(), null);
      await reference.delete();
      return { ok: true, path, auditId };
    },
  },
  {
    name: "undo_change",
    title: "Änderung rückgängig machen",
    description: "Eine über Claude gemachte Änderung zurücknehmen: stellt den vorherigen Stand wieder her (bzw. löscht ein neu angelegtes Dokument). ID aus list_changes.",
    inputSchema: S.obj({ auditId: S.str("ID aus dem Änderungsprotokoll") }, ["auditId"]),
    annotations: { destructiveHint: true, idempotentHint: true, openWorldHint: false },
    run: async (args, context) => {
      const database = getAdminDatabase();
      const reference = database.collection(AUDIT_COLLECTION).doc(String(args.auditId ?? "") || "-");
      const change = (await reference.get()).data() as { path: string; existed: boolean; before: Json | null; undone: boolean } | undefined;
      if (!change) throw new ToolError("Eintrag nicht gefunden");
      if (change.undone) return { ok: true, alreadyUndone: true };
      if (!change.path) throw new ToolError("Dieser Eintrag betrifft kein Dokument und lässt sich hier nicht zurücknehmen");
      const target = database.doc(checkPath(change.path, "doc"));
      const current = await target.get();
      if (change.existed && change.before) await target.set(fromJson(change.before) as DocumentData);
      else await target.delete();
      await reference.update({ undone: true, undoneAt: Date.now() });
      const auditId = await audit(context, "undo_change", change.path, current.exists ? current.data() : null, { undoOf: args.auditId });
      return { ok: true, path: change.path, restored: change.existed, auditId };
    },
  },
  {
    name: "seo_set_keyword",
    title: "SEO: Ziel-Keyword setzen",
    description: "Ziel-Keyword einer Seite im SEO-Center ändern (ID aus seo_pages). Protokolliert und mit undo_change umkehrbar.",
    inputSchema: S.obj({ pageId: S.str("ID der Seite"), keyword: S.str("neues Ziel-Keyword") }, ["pageId", "keyword"]),
    annotations: WRITE,
    run: async (args, context) => {
      const keyword = String(args.keyword ?? "").trim();
      if (keyword.length < 3 || keyword.length > 80) throw new ToolError("Keyword muss 3–80 Zeichen lang sein");
      const path = checkPath(`seoCenterPages/${String(args.pageId ?? "")}`, "doc");
      const before = await getAdminDatabase().doc(path).get();
      await (await import("@/lib/seoCenterRun")).updateSeoPageKeyword(ownerId(), String(args.pageId), keyword, "manual");
      return { ok: true, auditId: await audit(context, "seo_set_keyword", path, before.data() ?? null, { keyword }) };
    },
  },
  {
    name: "seo_undo_rewrite",
    title: "SEO: KI-Umbau zurücknehmen",
    description: "Stellt die Pagebuilder-Blöcke einer Seite vor einem KI-Umbau aus dem Backup wieder her (auditId = lastAuditId aus seo_pages).",
    inputSchema: S.obj({ auditId: S.str("ID der Analyse, deren Umbau zurückgenommen wird") }, ["auditId"]),
    annotations: { destructiveHint: true, idempotentHint: true, openWorldHint: false },
    run: async (args, context) => {
      const result = await (await import("@/lib/seoCenterApply")).undoSeoRewrite(ownerId(), String(args.auditId ?? ""));
      await audit(context, "seo_undo_rewrite", "", null, { auditId: args.auditId });
      return { ok: true, result: toJson(result) };
    },
  },
  {
    name: "seo_autopilot_control",
    title: "SEO-Autopilot steuern",
    description:
      "Autopilot starten (ändert Live-Seiten, Keywords und veröffentlicht ggf. Ratgeber), stoppen oder den letzten Lauf fortsetzen. Der Cron arbeitet danach alle 2 Minuten weiter; Fortschritt mit seo_autopilot_status.",
    inputSchema: S.obj(
      {
        action: S.str("start | stop | resume"),
        maxOptimize: S.num("start: max. Seiten (Standard 40)"),
        maxNewArticles: S.num("start: max. neue Ratgeber (Standard 5)"),
        autoPublish: S.bool("start: neue Ratgeber direkt veröffentlichen (Standard true)"),
        weekly: S.bool("start: wöchentlich wiederholen (Standard false)"),
      },
      ["action"],
    ),
    annotations: { destructiveHint: true, idempotentHint: false, openWorldHint: true },
    run: async (args, context) => {
      const autopilot = await import("@/lib/seoAutopilot");
      const owner = ownerId();
      if (args.action === "stop") await autopilot.stopSeoAutopilot(owner);
      else if (args.action === "resume") await autopilot.resumeSeoAutopilot(owner);
      else if (args.action === "start") {
        const settings: SeoAutopilotSettings = {
          maxOptimize: Math.max(0, Math.min(300, Math.round(Number(args.maxOptimize ?? DEFAULT_AUTOPILOT_SETTINGS.maxOptimize)))),
          maxNewArticles: Math.max(0, Math.min(20, Math.round(Number(args.maxNewArticles ?? DEFAULT_AUTOPILOT_SETTINGS.maxNewArticles)))),
          autoPublish: typeof args.autoPublish === "boolean" ? args.autoPublish : DEFAULT_AUTOPILOT_SETTINGS.autoPublish,
          weekly: args.weekly === true,
        };
        await autopilot.startSeoAutopilot(owner, settings);
      } else throw new ToolError("action muss start, stop oder resume sein");
      await audit(context, `seo_autopilot_${String(args.action)}`, "", null, args);
      const snapshot = await autopilot.seoAutopilotReference(owner).get();
      const run = autopilot.serializeSeoAutopilot(snapshot.data()!);
      return { ok: true, status: run.status, phase: run.phase, settings: run.settings };
    },
  },
  {
    name: "revalidate_pages",
    title: "Seiten neu erzeugen",
    description: "Öffentliche Seiten nach einer Datenänderung neu erzeugen lassen (Next.js-Cache), z. B. /stadt/olpe oder /blog/…",
    inputSchema: S.obj({ paths: { type: "array", items: { type: "string" }, description: "Pfade, beginnend mit /" } }, ["paths"]),
    annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false },
    run: async (args) => {
      const paths = (Array.isArray(args.paths) ? args.paths : []).map(String).filter((path) => path.startsWith("/")).slice(0, 200);
      if (!paths.length) throw new ToolError("paths fehlt");
      paths.forEach((path) => revalidateSafely(path));
      return { ok: true, revalidated: paths };
    },
  },
];
