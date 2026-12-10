import "server-only";

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { remainingApiTime } from "@/lib/apiDeadline";
import { serviceGenerationRules } from "@/lib/cityServiceContentPolicy";
import { fetchMapsRanking, fetchOrganicSerp, isDirectoryDomain, ownDomain, resolveGoogleRedirect } from "@/lib/dataForSeo";
import { getAdminDatabase } from "@/lib/firebaseAdmin";
import { generateGeminiJson } from "@/lib/gemini";
import { SEO_PAGE_COLLECTION } from "@/lib/seoCenterPages";
import { seoLengthField, truncateAtWord } from "@/lib/seoGeneratedContent";
import { diagnoseMaps, mapsKeywordFor } from "@/lib/seoMapsDiagnosis";
import { getOwnMapsProfile } from "@/lib/seoMapsProfile";
import { analyzeSeoPageContent } from "@/lib/seoPageAnalyzer";
import { blockOutline, readSeoPageBlocks } from "@/lib/seoPageTarget";
import { analyzeTerms } from "@/lib/seoTermAnalysis";
import type { SeoPageMetrics } from "@/types/city/SeoAnalysis";
import type {
  SeoAiReport,
  SeoCenterAudit,
  SeoCenterPage,
  SeoCompetitorAnalysis,
  SeoCompetitorProfile,
  SeoContentFeatures,
} from "@/types/seo/SeoCenter";

export const SEO_AUDIT_COLLECTION = "seoCenterAudits";
/** Wie Sistrix: die Top 5 je Keyword werden vollständig ausgewertet. */
const TOP_COMPETITORS = 5;
/** Weitere Kandidaten, falls eine Top-Seite nicht abrufbar ist (Bot-Schutz, PDF …). */
const COMPETITOR_CANDIDATES = 8;
const COMPETITOR_TIMEOUT_MS = 8_000;
const RANK_HISTORY_LIMIT = 52;
const EXCERPT_CHARS = 900;

/** Zu lange KI-Texte werden am Wortende gekürzt statt die ganze Analyse zu verwerfen. */
const text = (min: number, max: number) =>
  z.string().trim().min(min).transform((value) => truncateAtWord(value.replace(/\*\*/gu, ""), max));
const list = <T extends z.ZodTypeAny>(item: T, max: number) => z.array(item).transform((items) => items.slice(0, max));
const subScore = z.number().min(0).max(100).transform(Math.round);

const SUB_SCORE_KEYS = ["content", "relevance", "technical", "local", "conversion"] as const;

/** Fehlt der KI ein Teilwert, gilt die Gesamtbewertung – statt die ganze Analyse zu verwerfen. */
function fillSubScores(value: unknown) {
  if (!value || typeof value !== "object") return value;
  const report = value as { score?: unknown; subScores?: Record<string, unknown> };
  const subScores = { ...(report.subScores ?? {}) };
  SUB_SCORE_KEYS.forEach((key) => {
    if (typeof subScores[key] !== "number") subScores[key] = report.score;
  });
  return { ...report, subScores };
}

const reportSchema = z.preprocess(fillSubScores, z.object({
  score: subScore,
  subScores: z.object({ content: subScore, relevance: subScore, technical: subScore, local: subScore, conversion: subScore }),
  summary: text(20, 1_500),
  searchIntent: text(5, 500),
  competitorInsights: list(
    z.object({ domain: text(3, 120), rank: z.number().int().nullable(), strengths: list(text(5, 300), 5) }),
    TOP_COMPETITORS,
  ),
  ourStrengths: list(text(5, 300), 6),
  topicCoverage: list(
    z.object({ topic: text(3, 150), competitors: z.number().int().min(0).max(10), covered: z.boolean(), note: text(0, 300).default("") }),
    15,
  ),
  optimizationPlan: list(
    z.object({
      action: z.enum(["behalten", "überarbeiten", "entfernen", "neu"]),
      blockId: z.string().trim().max(120).nullable(),
      target: text(3, 200),
      reason: text(5, 400),
    }),
    20,
  ),
  issues: list(
    z.object({
      priority: z.enum(["hoch", "mittel", "niedrig"]),
      area: text(2, 60),
      finding: text(5, 600),
      action: text(5, 800),
      fix: z.enum(["meta", "content", "faq", "manual"]),
    }),
    14,
  ),
  recommendedTitle: seoLengthField(25, 60),
  recommendedMetaDescription: seoLengthField(110, 158),
  recommendedH1: text(5, 120),
  contentGaps: list(z.object({ heading: text(3, 150), brief: text(10, 600) }), 6),
  faqSuggestions: list(z.object({ question: text(5, 250), answer: text(10, 800) }), 6),
  localSeo: list(text(5, 400), 6),
}));

const REPORT_JSON_FORMAT = `{"score":number,"subScores":{"content":number,"relevance":number,"technical":number,"local":number,"conversion":number},"summary":string,"searchIntent":string,"competitorInsights":[{"domain":string,"rank":number|null,"strengths":[string]}],"ourStrengths":[string],"topicCoverage":[{"topic":string,"competitors":number,"covered":boolean,"note":string}],"optimizationPlan":[{"action":"behalten"|"überarbeiten"|"entfernen"|"neu","blockId":string|null,"target":string,"reason":string}],"issues":[{"priority":"hoch"|"mittel"|"niedrig","area":string,"finding":string,"action":string,"fix":"meta"|"content"|"faq"|"manual"}],"recommendedTitle":string,"recommendedMetaDescription":string,"recommendedH1":string,"contentGaps":[{"heading":string,"brief":string}],"faqSuggestions":[{"question":string,"answer":string}],"localSeo":[string]}`;

function withTimeout<T>(promise: Promise<T>, ms: number) {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error("Zeitüberschreitung")), ms)),
  ]);
}

function domainOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./u, "");
  } catch {
    return url;
  }
}

function profileOf(rank: number | null, metrics: SeoPageMetrics, features: SeoContentFeatures): SeoCompetitorProfile {
  return {
    rank,
    domain: domainOf(metrics.finalUrl),
    url: metrics.finalUrl,
    title: metrics.title,
    h1: metrics.headings.h1[0] ?? "",
    outline: [...metrics.headings.h2].slice(0, 25),
    wordCount: features.mainWords || metrics.wordCount,
    h2Count: metrics.headings.h2.length,
    images: metrics.images,
    internalLinks: metrics.internalLinks,
    schemaTypes: metrics.schemaTypes,
    technicalScore: metrics.score,
    features,
  };
}

/** Kompakte Darstellung eines Profils für den KI-Prompt. */
function promptProfile(profile: SeoCompetitorProfile, excerpt: string) {
  const { features } = profile;
  return {
    rank: profile.rank,
    domain: profile.domain,
    title: profile.title,
    h1: profile.h1,
    h2Outline: profile.outline,
    words: profile.wordCount,
    images: profile.images,
    internalLinks: profile.internalLinks,
    schema: profile.schemaTypes,
    faq: features.faq,
    pricing: features.pricing,
    tables: features.tables,
    lists: features.lists,
    videos: features.videos,
    forms: features.forms,
    phoneLinks: features.phoneLinks,
    reviews: features.reviews,
    avgSentenceWords: features.avgSentenceWords,
    keywordInTitle: features.keywordInTitle,
    keywordInH1: features.keywordInH1,
    keywordInUrl: features.keywordInUrl,
    keywordDensityPer100: features.keywordDensity,
    textExcerpt: excerpt.slice(0, EXCERPT_CHARS),
  };
}

function serviceKeyOf(path: string) {
  const segment = path.split("/").filter(Boolean)[2];
  return segment as Parameters<typeof serviceGenerationRules>[0] | undefined;
}

async function loadPage(ownerId: string, pageId: string) {
  const reference = getAdminDatabase().collection(SEO_PAGE_COLLECTION).doc(pageId);
  const snapshot = await reference.get();
  if (!snapshot.exists || snapshot.get("ownerId") !== ownerId) throw new Error("Seite nicht gefunden.");
  const page = snapshot.data() as SeoCenterPage;
  if (!page.keyword.trim()) throw new Error(`Für ${page.path} ist kein Keyword festgelegt.`);
  return { reference, page };
}

function nextRankHistory(page: SeoCenterPage, rank: number | null, checkedAt: number) {
  return [...(page.rankHistory ?? []), { checkedAt, rank }].slice(-RANK_HISTORY_LIMIT);
}

/** Nur die Position prüfen (wöchentliches Rank-Tracking, günstig). */
export async function checkSeoPageRank(ownerId: string, pageId: string) {
  const { reference, page } = await loadPage(ownerId, pageId);
  const serp = await fetchOrganicSerp({ keyword: page.keyword, locationCoordinate: page.locationCoordinate });
  const now = Date.now();
  await reference.update({ rank: serp.ownRank, rankCheckedAt: now, rankHistory: nextRankHistory(page, serp.ownRank, now), updatedAt: now });
  return { rank: serp.ownRank, cost: serp.cost };
}

/**
 * Vollständige Wettbewerbsanalyse einer Seite: Top 5 auslesen, mit unserer Seite
 * (inkl. Pagebuilder-Blöcken) vergleichen, Termanalyse und KI-Bericht mit Block-Plan.
 */
export async function auditSeoPage(ownerId: string, pageId: string, deadlineAt: number) {
  const { reference, page } = await loadPage(ownerId, pageId);
  // Google Maps aus Sicht eines Suchenden in der Stadt, mit dem Gattungs-Keyword der Leistung
  const mapsKeyword = mapsKeywordFor(page);

  const [serp, maps, own, blocks] = await Promise.all([
    fetchOrganicSerp({ keyword: page.keyword, locationCoordinate: page.locationCoordinate }),
    mapsKeyword
      ? fetchMapsRanking({ keyword: mapsKeyword, locationCoordinate: page.locationCoordinate }).catch((error) => {
          console.warn("Maps ranking failed", page.path, error);
          return null;
        })
      : Promise.resolve(null),
    withTimeout(analyzeSeoPageContent(page.url, page.keyword), 12_000).catch((error) => {
      console.warn("Own page analysis failed", page.url, error);
      return null;
    }),
    readSeoPageBlocks(ownerId, page),
  ]);

  // Top 5 der Konkurrenz: echte Anbieter- und Ratgeberseiten vor Verzeichnissen;
  // fällt eine Seite aus, rückt die nächste nach
  const others = serp.results.filter((result) => !result.isOwn);
  const prioritized = [...others.filter((result) => !isDirectoryDomain(result.domain)), ...others.filter((result) => isDirectoryDomain(result.domain))];
  const withUrls = await Promise.all(
    prioritized.map(async (result) => {
      const resolved = result.redirectUrl ? await resolveGoogleRedirect(result.redirectUrl).catch(() => null) : null;
      return { result, url: resolved ?? (result.urlIsExact ? result.url : null) };
    }),
  );
  const candidates = withUrls.filter((entry): entry is { result: (typeof entry)["result"]; url: string } => Boolean(entry.url)).slice(0, COMPETITOR_CANDIDATES);
  const fetched = await Promise.allSettled(
    candidates.map((entry) => withTimeout(analyzeSeoPageContent(entry.url, page.keyword), COMPETITOR_TIMEOUT_MS)),
  );
  const competitors = fetched
    .flatMap((result, index) => (result.status === "fulfilled" && result.value.features.mainWords >= 80 ? [{ rank: candidates[index].result.rank, ...result.value }] : []))
    .slice(0, TOP_COMPETITORS)
    .sort((left, right) => left.rank - right.rank);
  const usedRanks = new Set(competitors.map((entry) => entry.rank));
  const skipped = others
    .filter((result) => !usedRanks.has(result.rank))
    .map((result) => {
      const candidate = candidates.findIndex((entry) => entry.result.rank === result.rank);
      const outcome = candidate >= 0 ? fetched[candidate] : null;
      const reason = !withUrls.find((entry) => entry.result.rank === result.rank)?.url
        ? "Adresse nicht ermittelbar"
        : !outcome
          ? isDirectoryDomain(result.domain) ? "Verzeichnis (genug echte Konkurrenten)" : "nicht mehr benötigt"
          : outcome.status === "rejected"
            ? "nicht abrufbar (Bot-Schutz/Zeitüberschreitung)"
            : outcome.value.features.mainWords < 80
              ? "kaum Inhalt"
              : isDirectoryDomain(result.domain) ? "Verzeichnis (genug echte Konkurrenten)" : "nicht mehr benötigt";
      return { rank: result.rank, domain: result.domain, reason };
    });

  const ownProfile = own ? profileOf(serp.ownRank, own.metrics, own.features) : null;
  const competitorProfiles = competitors.map((entry) => profileOf(entry.rank, entry.metrics, entry.features));
  const terms = analyzeTerms({
    competitorTexts: competitors.map((entry) => entry.text),
    ownText: own?.text ?? null,
    exclude: [ownDomain(), "umzugshelden", ...competitorProfiles.map((profile) => profile.domain.split(".")[0])],
  });
  const competitorAnalysis: SeoCompetitorAnalysis = {
    analyzedAt: Date.now(),
    own: ownProfile,
    competitors: competitorProfiles,
    skipped,
    terms,
  };
  const outline = blocks ? blockOutline(blocks) : null;
  const [centerLat, centerLng] = page.locationCoordinate.split(",").map(Number);
  const mapsProfile = maps && mapsKeyword ? await getOwnMapsProfile(ownerId).catch(() => null) : null;
  const mapsDiagnosis =
    maps && mapsKeyword && mapsProfile && Number.isFinite(centerLat) && Number.isFinite(centerLng)
      ? diagnoseMaps({ keyword: mapsKeyword, location: page.locationName, center: { lat: centerLat, lng: centerLng }, results: maps.results, ownRank: maps.ownRank, profile: mapsProfile })
      : null;

  const serviceKey = page.pageType === "stadt-service" ? serviceKeyOf(page.path) : undefined;
  const response = await generateGeminiJson({
    temperature: 0.2,
    timeoutMs: Math.max(15_000, Math.min(remainingApiTime(deadlineAt) - 3_000, 55_000)),
    maxOutputTokens: 8_192,
    thinkingBudget: 0,
    systemInstruction: `Du bist Senior-SEO-Berater (Arbeitsweise wie SISTRIX Optimizer + Content-Assistent) für Local SEO eines regionalen Umzugs- und Dienstleistungsunternehmens (Umzugshelden, Sitz Olpe).
Ziel: Unsere Seite soll für das Keyword aus Sicht des Ortes besser sein als die Top 5.

Vorgehen:
1. Suchintention bestimmen (searchIntent).
2. Jede Top-Seite einzeln auswerten: Was macht sie konkret besser als wir (competitorInsights: Struktur, Themen, Tiefe, Vertrauen, lokale Relevanz, Conversion, Technik)? Nutze h2Outline, Kennzahlen und textExcerpt. Konkret, mit Beispielen aus der Seite, keine Allgemeinplätze.
3. ourStrengths: Was wir schon besser machen.
4. topicCoverage: Themen, die die Top-Seiten behandeln (competitors = Anzahl der Top-Seiten mit dem Thema) und ob wir sie abdecken.
5. Termanalyse (terms) einbeziehen: Begriffe mit Status "fehlt"/"zu wenig" gehören in die Inhalte, "zu viel" deutet auf Überoptimierung.
6. subScores 0–100: content (Tiefe/Themen vs. Top 5), relevance (Keyword/Terme/Suchintention), technical (Title, Meta, H-Struktur, Schema, Bilder), local (Ortsbezug, Maps, NAP), conversion (CTA, Vertrauen, Kontakt). score = Gesamtbewertung.
7. optimizationPlan (max. 12 Einträge, wichtigste zuerst): Plan für UNSERE Seite auf Ebene der Pagebuilder-Blöcke (ourBlocks). Nur Blöcke, an denen sich etwas ändern soll: "überarbeiten" oder "entfernen" (dünn, doppelt, irrelevant) mit blockId aus ourBlocks; neue Abschnitte mit "neu", blockId = id des Blocks, NACH dem eingefügt werden soll (oder null). target = konkrete Maßnahme in einem Satz (z. B. „Leistungsblock um Halteverbotszone und Einpackservice ergänzen“), nicht der Feldname. Hero, Kontakt, Nachbarorte, andere Leistungen und Standortblöcke nie entfernen. Ohne ourBlocks: nur "neu"-Einträge.
8. issues: konkrete Probleme nach Wirkung sortiert; fix: "meta" (Title/Description), "content" (Inhalte), "faq", "manual" (Technik, Backlinks, Google-Unternehmensprofil, Bewertungen).
recommendedTitle max. 60 Zeichen mit Keyword vorn, recommendedMetaDescription 120–155 Zeichen mit Nutzen und Handlungsaufforderung.
contentGaps: Themen, die uns fehlen (Überschrift + Briefing). faqSuggestions: Fragen, die Suchende stellen, mit Antwort. localSeo: Maßnahmen für lokale Sichtbarkeit.
Erfinde keine Fakten über die Umzugshelden (Preise, Garantien, Jahre, Bewertungen, Öffnungszeiten, Kontaktdaten) und plane keine Inhalte, die solche Zusagen erfordern. Keine Links auf fremde Seiten empfehlen. Kein Markdown.
${serviceKey ? serviceGenerationRules(serviceKey).join("\n") : ""}
Antworte ausschließlich als JSON:
${REPORT_JSON_FORMAT}`,
    prompt: JSON.stringify({
      keyword: page.keyword,
      location: page.locationName,
      ourPage: {
        url: page.url,
        pageType: page.pageType,
        rank: serp.ownRank,
        profile: ownProfile ? promptProfile(ownProfile, own?.text ?? "") : "nicht abrufbar",
      },
      ourBlocks: outline ?? "Seite ohne Pagebuilder-Blöcke",
      serpFeatures: serp.features,
      top10: serp.results.map(({ rank, domain, title, description, isOwn }) => ({ rank, domain, title, description, isOwn })),
      top5Analysis: competitors.map((entry, index) => promptProfile(competitorProfiles[index], entry.text)),
      terms,
      googleMaps: maps
        ? {
            keyword: mapsKeyword,
            ownRank: maps.ownRank,
            top: maps.results.slice(0, 5).map(({ rank, title, rating, reviews, category, city, photos }) => ({ rank, title, rating, reviews, category, city, photos })),
            diagnosis: mapsDiagnosis ? { distanceKm: mapsDiagnosis.distanceKm, reasons: mapsDiagnosis.reasons.map((reason) => reason.text) } : undefined,
          }
        : undefined,
    }),
  });
  const parsed = reportSchema.parse(response);
  const knownBlocks = new Set(outline?.map((block) => block.id) ?? []);
  const report: SeoAiReport = {
    ...parsed,
    // Nur Block-IDs übernehmen, die es wirklich gibt
    optimizationPlan: parsed.optimizationPlan.map((step) => ({ ...step, blockId: step.blockId && knownBlocks.has(step.blockId) ? step.blockId : null })),
    issues: parsed.issues.map((issue) => ({ ...issue, id: randomUUID().slice(0, 8) })),
  };

  const now = Date.now();
  const auditReference = getAdminDatabase().collection(SEO_AUDIT_COLLECTION).doc();
  const audit: SeoCenterAudit = {
    id: auditReference.id,
    ownerId,
    pageId,
    path: page.path,
    keyword: page.keyword,
    locationName: page.locationName,
    ownRank: serp.ownRank,
    ownRankedUrl: serp.ownUrl,
    serp: serp.results,
    serpFeatures: serp.features,
    maps: maps?.results ?? null,
    ownMapsRank: maps?.ownRank ?? null,
    ...(mapsKeyword && maps ? { mapsKeyword } : {}),
    ...(mapsDiagnosis ? { mapsDiagnosis } : {}),
    ownMetrics: own?.metrics ?? null,
    competitorMetrics: competitors.map((entry) => ({ ...entry.metrics, rank: entry.rank })),
    competitorAnalysis,
    report,
    costUsd: serp.cost + (maps?.cost ?? 0),
    createdAt: now,
  };
  await auditReference.set(JSON.parse(JSON.stringify(audit)));
  await reference.update({
    lastAuditId: audit.id,
    lastAuditAt: now,
    score: report.score,
    rank: serp.ownRank,
    rankCheckedAt: now,
    rankHistory: nextRankHistory(page, serp.ownRank, now),
    openIssues: report.issues.length,
    updatedAt: now,
  });
  return audit;
}

export async function getSeoAudit(ownerId: string, auditId: string) {
  const snapshot = await getAdminDatabase().collection(SEO_AUDIT_COLLECTION).doc(auditId).get();
  if (!snapshot.exists || snapshot.get("ownerId") !== ownerId) throw new Error("Analyse nicht gefunden.");
  return snapshot.data() as SeoCenterAudit;
}
