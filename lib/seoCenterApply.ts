import { writePage } from "@/lib/pageVersions";
import type { ChangeContext } from "@/types/seo/SeoHistory";
import "server-only";

import { FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
import { FIRM_LOCATION, FIXED_PRICE_GUARANTEE } from "@/lib/businessProfile";
import { SERVICE_RADIUS_KM } from "@/statics/Lists";
import { serviceGenerationRules } from "@/lib/cityServiceContentPolicy";
import { getAdminDatabase } from "@/lib/firebaseAdmin";
import { generateGeminiJson } from "@/lib/gemini";
import { filterGenerationContent } from "@/lib/generationPagePolicy";
import { getGenerationPages } from "@/lib/generationPages";
import { applyBlockOperations, editableContent } from "@/lib/seoBlockRewrite";
import { getSeoAudit, SEO_AUDIT_COLLECTION } from "@/lib/seoCenterAudit";
import { SEO_PAGE_COLLECTION } from "@/lib/seoCenterPages";
import { createGeneratedSectionBlocks, GENERATED_SECTION_JSON_FORMAT, generatedSectionSchema } from "@/lib/seoGeneratedContent";
import { resolveTarget, revalidateSafely } from "@/lib/seoPageTarget";
import type { CityServiceBlock } from "@/types/city/CityServicePage";
import type { SeoCenterAudit, SeoCenterPage, SeoFixType, SeoRewriteSummary } from "@/types/seo/SeoCenter";

/** Backups vor jeder KI-Neustrukturierung (für „Rückgängig“). */
const REWRITE_BACKUP_COLLECTION = "seoCenterRewrites";

async function loadContext(ownerId: string, auditId: string) {
  const audit = await getSeoAudit(ownerId, auditId);
  const pageSnapshot = await getAdminDatabase().collection(SEO_PAGE_COLLECTION).doc(audit.pageId).get();
  if (!pageSnapshot.exists) throw new Error("Seite nicht gefunden.");
  const page = pageSnapshot.data() as SeoCenterPage;
  if (!page.editable) throw new Error("Diese Seite liegt im Code und kann nicht automatisch geändert werden.");
  return { audit, page, target: await resolveTarget(ownerId, page) };
}

async function markApplied(audit: SeoCenterAudit, fixes: SeoFixType[], fields: Record<string, unknown>) {
  const now = Date.now();
  await getAdminDatabase().collection(SEO_AUDIT_COLLECTION).doc(audit.id).update({
    ...fields,
    "report.issues": audit.report.issues.map((issue) => (fixes.includes(issue.fix) ? { ...issue, appliedAt: now } : issue)),
  });
  const open = audit.report.issues.filter((issue) => !fixes.includes(issue.fix) && !issue.appliedAt).length;
  await getAdminDatabase().collection(SEO_PAGE_COLLECTION).doc(audit.pageId).update({ openIssues: open, updatedAt: now });
}

const DEFAULT_CONTEXT: ChangeContext = { trigger: "seo-center", actor: "SEO-Center", reason: "" };

const contextFor = (context: ChangeContext | undefined, audit: SeoCenterAudit, what: string): ChangeContext => ({
  ...(context ?? DEFAULT_CONTEXT),
  reason: context?.reason || `${what} für „${audit.keyword}“`,
});

/** Übernimmt den empfohlenen Title und die Meta-Description. */
export async function applySeoMeta(ownerId: string, auditId: string, override?: { title: string; description: string }, context?: ChangeContext) {
  const { audit, page, target } = await loadContext(ownerId, auditId);
  const title = override?.title.trim() || audit.report.recommendedTitle;
  const description = override?.description.trim() || audit.report.recommendedMetaDescription;
  const exists = (await target.reference.get()).exists;
  await writePage(
    !exists && target.baseFields
      ? { kind: "set", reference: target.reference, data: { ...target.baseFields, inheritTemplate: true, seo: { title, description }, updatedAt: Date.now() } }
      : { kind: "update", reference: target.reference, data: { ...target.metaFields(title, description), updatedAt: Date.now() } },
    contextFor(context, audit, "Titel und Beschreibung verbessert"),
  );
  await markApplied(audit, ["meta"], { metaAppliedAt: Date.now() });
  revalidateSafely(page.path);
  return { title, description };
}

const reason = z.string().trim().max(400).catch("");
/** Pagebuilder-Namen, die die KI gelegentlich statt der Abschnittstypen verwendet. */
const SECTION_TYPE_ALIASES: Record<string, string> = { cardGrid: "cards", checkList: "checklist", intro: "text", steps: "process", accordion: "faq" };
const sectionSchema = z.preprocess(
  (value) =>
    value && typeof value === "object" && "type" in value
      ? { ...value, type: SECTION_TYPE_ALIASES[String((value as { type: unknown }).type)] ?? (value as { type: unknown }).type }
      : value,
  generatedSectionSchema,
);
const updateSchema = z.object({ blockId: z.string().trim().min(1), fields: z.record(z.string(), z.unknown()), reason });
const removalSchema = z.object({ blockId: z.string().trim().min(1), reason });
const additionSchema = z.object({ afterBlockId: z.string().trim().nullable().catch(null), section: sectionSchema, reason });

/** Gültige Einträge übernehmen, ungültige einzeln verwerfen. */
function validItems<T extends z.ZodTypeAny>(value: unknown, schema: T, max: number): Array<z.infer<T>> {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const parsed = schema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  }).slice(0, max);
}

function parseRewrite(response: unknown) {
  const record = (response && typeof response === "object" ? response : {}) as Record<string, unknown>;
  return {
    updates: validItems(record.updates, updateSchema, 25),
    removals: validItems(record.removals, removalSchema, 10),
    additions: validItems(record.additions, additionSchema, 6),
  };
}

/** Belegbare Fakten, auf die sich die KI stützen darf (alles andere wird nicht behauptet). */
const COMPANY_FACTS = {
  name: "Umzugshelden",
  location: `Firmensitz ${FIRM_LOCATION}, Einsatz im Kreis Olpe und ${SERVICE_RADIUS_KM} km Umkreis (Siegerland und Umgebung)`,
  guarantee: FIXED_PRICE_GUARANTEE,
  services: ["Umzugsservice (Privat- und Firmenumzüge)", "Entrümpelung und Haushaltsauflösung", "Anstricharbeiten (Schönheitsreparaturen)", "Möbel-Service (Ab- und Aufbau, Montage)", "Seniorenumzug"],
  contact: "Anfrage über das Formular oder per Telefon auf der Seite – keine Kontaktdaten in Texte schreiben.",
};

/** Die wichtigsten Erkenntnisse der Wettbewerbsanalyse für den Umbau-Prompt. */
function analysisBrief(audit: SeoCenterAudit) {
  const { report, competitorAnalysis } = audit;
  return {
    diagnosis: audit.diagnosis?.findings ?? [],
    searchIntent: report.searchIntent,
    recommendedH1: report.recommendedH1,
    optimizationPlan: report.optimizationPlan ?? [],
    competitorInsights: report.competitorInsights ?? [],
    topicCoverage: (report.topicCoverage ?? []).filter((topic) => !topic.covered),
    contentGaps: report.contentGaps,
    faqSuggestions: report.faqSuggestions,
    contentIssues: report.issues.filter((issue) => issue.fix === "content" || issue.fix === "faq").map(({ finding, action }) => ({ finding, action })),
    missingTerms: (competitorAnalysis?.terms ?? []).filter((term) => term.status === "fehlt" || term.status === "zu wenig").map((term) => term.term),
    overusedTerms: (competitorAnalysis?.terms ?? []).filter((term) => term.status === "zu viel").map((term) => term.term),
    top5Outlines: (competitorAnalysis?.competitors ?? []).map((competitor) => ({ rank: competitor.rank, domain: competitor.domain, words: competitor.wordCount, h2: competitor.outline })),
    ourWords: competitorAnalysis?.own?.wordCount ?? audit.ownMetrics?.wordCount ?? null,
    searchQueries: audit.searchQueries ?? [],
    researchKeywords: audit.researchKeywords ?? [],
  };
}

/**
 * Baut die Seite anhand der Wettbewerbsanalyse um: bestehende Blöcke überarbeiten,
 * schwache Blöcke entfernen, fehlende Abschnitte neu anlegen – alles als gültige
 * Pagebuilder-Blöcke. Vorher wird das Dokument gesichert (Rückgängig möglich).
 */
export async function applySeoRewrite(ownerId: string, auditId: string, timeoutMs = 50_000, context?: ChangeContext): Promise<SeoRewriteSummary> {
  const { audit, page, target } = await loadContext(ownerId, auditId);
  const blocks = (await target.readBlocks()) ?? (page.pageType === "blog" ? [] : null);
  if (!blocks) throw new Error("Diese Seite hat keine Pagebuilder-Blöcke, die umgebaut werden können.");

  const response = await generateGeminiJson({
    temperature: 0.35,
    timeoutMs,
    maxOutputTokens: 12_288,
    thinkingBudget: 0,
    publicText: "write",
    systemInstruction: `Du bist SEO-Redakteur und baust eine bestehende Pagebuilder-Seite eines regionalen Umzugs- und Dienstleistungsunternehmens (Umzugshelden, Sitz ${FIRM_LOCATION}) so um, dass sie für das Keyword besser ist als die Top 5 bei Google.
Grundlage ist die Wettbewerbsanalyse (analysis) mit Block-Plan, Konkurrenz-Stärken, fehlenden Themen und Termen.
analysis.searchQueries sind echte Suchanfragen aus der Google Search Console (Kaufabsicht zuerst). Überschriften, Texte und FAQ so schreiben, dass diese Anfragen klar beantwortet werden – sinngemäß und in natürlichen Sätzen, nie als Liste von Suchbegriffen. Anfragen mit matchesKeyword = false nur aufgreifen, wenn sie zum Thema der Seite passen.
analysis.researchKeywords sind Haupt- und Nebenkeywords mit echtem Suchvolumen pro Monat: Synonyme mit viel Volumen bekommen eine eigene Zwischenüberschrift oder einen kurzen Abschnitt, die übrigen kommen natürlich im Text vor.

analysis.diagnosis sind belegte Befunde (Search Console, Google-Index, Top 5). Behebe zuerst die mit severity "hoch". Ist unsere Seite länger als die Top 5, kürze: allgemeine Absätze entfernen oder zusammenführen, statt neue Abschnitte anzulegen.
Ortsteile, Straßen und Entfernungen nur nennen, wenn sie schon auf der Seite stehen; nie einen Firmensitz oder ein Büro im Ort behaupten, wenn es nicht der Firmensitz ist.

Du lieferst NUR Änderungen, unveränderte Blöcke lässt du weg:
- updates: bestehende Blöcke (blockId aus blocks) inhaltlich verbessern. fields enthält nur die zu ändernden Textfelder mit GENAU derselben Struktur wie im Block (String bleibt String, Liste von Strings bleibt Liste von Strings, Liste von Objekten behält dieselben Schlüssel). Felder, die nicht im Block stehen, gibt es nicht.
  Beim Hero ist "title" die H1 – nutze die empfohlene H1. Texte konkret, lokal, mit Keyword und fehlenden Termen natürlich eingebaut, ohne Keyword-Stuffing.
- removals: dünne, doppelte oder für die Suchintention irrelevante Inhaltsblöcke (nur intro, imageText, cardGrid, checkList, process, accordion, stats, spacer). Ersetze ihren Inhalt lieber durch einen besseren neuen Abschnitt.
- additions: neue Abschnitte für fehlende Themen. afterBlockId = id des Blocks, nach dem der Abschnitt stehen soll (null = vor FAQ/Kontakt). section im Format ${GENERATED_SECTION_JSON_FORMAT}; für cards, checklist und process mindestens drei items, für faq mindestens drei faqItems. Kein "cta"-Typ.
- Fehlende FAQ-Fragen in einen bestehenden faq-Block per update (items erweitern) statt einen zweiten FAQ-Block anzulegen.
- reason: kurz, welche Schwäche gegenüber der Konkurrenz damit behoben wird.
- Mehrere Blöcke zum selben Thema (häufig ältere Blöcke mit id "seo-…"): zu einem starken Block zusammenführen – einen per update überarbeiten, die übrigen per removals entfernen.
- Blöcke mit "locked": true nie ändern oder entfernen.
Regeln für Fakten (streng):
- Leistungen der Umzugshelden sind ausschließlich companyFacts.services sowie Leistungen, die bereits auf der Seite stehen. Keine neuen Leistungen erfinden (z. B. Lagerung, Einlagerung, Beiladung, Klaviertransport, Auslandsumzug), wenn sie dort nicht stehen.
- Keine Preise, Pakete, Rabatte, Garantien (einzige Ausnahme: die Festpreisgarantie aus companyFacts.guarantee), Versicherungsumfänge, Zertifikate, Jahreszahlen, Erfahrungsjahre, Mitarbeiterzahlen, Bewertungen, Öffnungs- oder Reaktionszeiten, Adressen, E-Mail-Adressen oder Telefonnummern nennen. Solche Sätze werden automatisch gelöscht.
- Ratgeber-Inhalte (z. B. was eine Halteverbotszone ist, wie man einen Umzug plant, was die Kosten beeinflusst) sind erwünscht, solange sie keine konkreten Zusagen des Unternehmens enthalten.
- Keine Links, kein Markdown außer **fett**. Deutsch, Sie-Form.
${target.serviceKey ? serviceGenerationRules(target.serviceKey).join("\n") : ""}
Antworte ausschließlich als JSON:
{"updates":[{"blockId":string,"fields":object,"reason":string}],"removals":[{"blockId":string,"reason":string}],"additions":[{"afterBlockId":string|null,"section":object,"reason":string}]}`,
    prompt: JSON.stringify({
      keyword: audit.keyword,
      location: target.cityName || audit.locationName,
      companyFacts: COMPANY_FACTS,
      analysis: analysisBrief(audit),
      blocks: blocks.map(editableContent),
    }),
  });
  const operations = parseRewrite(response);
  const prefix = `seo-${Date.now().toString(36)}`;
  const result = applyBlockOperations(blocks, operations, (section, index) =>
    section.type === "cta" ? [] : createGeneratedSectionBlocks([section], `${prefix}-${index}`, index),
  );
  if (!result.changes.length) throw new Error("Die KI hat keine verwertbaren Änderungen geliefert.");
  const next: CityServiceBlock[] = filterGenerationContent(JSON.parse(JSON.stringify(result.blocks)), await getGenerationPages());

  // Backup des kompletten Dokuments vor der Änderung
  const before = await target.reference.get();
  const database = getAdminDatabase();
  await database.collection(REWRITE_BACKUP_COLLECTION).doc(audit.id).set({
    ownerId,
    pageId: audit.pageId,
    path: page.path,
    documentPath: target.reference.path,
    existed: before.exists,
    data: before.exists ? before.data() : null,
    createdAt: Date.now(),
  });
  const fields = { ...target.blockFields(next), updatedAt: Date.now() };
  await writePage(
    !before.exists && target.baseFields
      ? { kind: "set", reference: target.reference, data: { ...target.baseFields, ...fields } }
      : { kind: "update", reference: target.reference, data: fields },
    contextFor(context, audit, "Inhalt anhand der Top 5 umgebaut"),
  );

  const count = (op: string) => result.changes.filter((change) => change.op === op).length;
  const summary: SeoRewriteSummary = {
    appliedAt: Date.now(),
    updated: count("update"),
    added: count("add"),
    removed: count("remove"),
    changes: result.changes,
  };
  await markApplied(audit, ["content", "faq"], { contentAppliedAt: summary.appliedAt, rewrite: JSON.parse(JSON.stringify(summary)) });
  revalidateSafely(page.path);
  return summary;
}

/** Backups von Umbauten seit `since` (Analyse-Id, Seite, Zeitpunkt) – egal ob manuell, Autopilot oder Automatik. */
export async function listRewriteBackupsSince(ownerId: string, since: number) {
  // nur nach createdAt filtern (Einzelfeld-Index), Owner im Code prüfen
  const snapshot = await getAdminDatabase().collection(REWRITE_BACKUP_COLLECTION).where("createdAt", ">=", since).select("ownerId", "pageId", "createdAt").get();
  return snapshot.docs
    .filter((document) => document.get("ownerId") === ownerId)
    .map((document) => ({ auditId: document.id, pageId: String(document.get("pageId")), createdAt: Number(document.get("createdAt")) }));
}

/** Stellt die Seite auf den Stand vor der KI-Neustrukturierung zurück. */
export async function undoSeoRewrite(ownerId: string, auditId: string, actor = "SEO-Center") {
  const database = getAdminDatabase();
  const backup = await database.collection(REWRITE_BACKUP_COLLECTION).doc(auditId).get();
  if (!backup.exists || backup.get("ownerId") !== ownerId) throw new Error("Für diese Analyse gibt es kein Backup.");
  const reference = database.doc(String(backup.get("documentPath")));
  await writePage(
    backup.get("existed") ? { kind: "set", reference, data: { ...backup.get("data"), updatedAt: Date.now() } } : { kind: "delete", reference },
    { trigger: "zuruecksetzen", actor, reason: "KI-Umbau zurückgenommen" },
  );
  const audit = await getSeoAudit(ownerId, auditId);
  await database.collection(SEO_AUDIT_COLLECTION).doc(auditId).update({
    contentAppliedAt: FieldValue.delete(),
    "rewrite.undoneAt": Date.now(),
    // FieldValue.delete() ist in Array-Elementen nicht erlaubt – Feld daher weglassen
    "report.issues": audit.report.issues.map(({ appliedAt, ...issue }) =>
      issue.fix === "content" || issue.fix === "faq" || !appliedAt ? issue : { ...issue, appliedAt },
    ),
  });
  revalidateSafely(String(backup.get("path")));
  return { path: String(backup.get("path")) };
}
