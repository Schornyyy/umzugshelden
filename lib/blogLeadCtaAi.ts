import { writePage } from "@/lib/pageVersions";
import "server-only";

import { z } from "zod";
import { blogServiceKey, defaultBlogLeadTexts } from "@/lib/blogLeadCta";
import { getAdminDatabase } from "@/lib/firebaseAdmin";
import { generateGeminiJson } from "@/lib/gemini";
import { hasUnverifiableClaim } from "@/lib/seoBlockRewrite";
import type { BlogPage } from "@/types/blog/BlogPage";

const BLOG_COLLECTION = "blogPages_umzugshelden";

/** Kurzer Text ohne erfundene Zusagen (Preise, Zeiten, Garantien …) – sonst Standardtext. */
const claimFree = (max: number) =>
  z
    .string()
    .trim()
    .min(8)
    .max(max)
    .refine((value) => !hasUnverifiableClaim(value), "enthält unbelegbare Zusage");

const leadCtaSchema = z.object({
  headlines: z.array(z.unknown()).transform((items) => items.flatMap((item) => (claimFree(110).safeParse(item).success ? [String(item).trim()] : [])).slice(0, 3)),
  // Ungültige Einzelfelder fallen auf den Standardtext zurück, statt alles zu verwerfen
  popupTitle: claimFree(80).catch(""),
  popupText: claimFree(240).catch(""),
  buttonLabel: z.string().trim().min(4).max(32).refine((value) => !hasUnverifiableClaim(value)).catch(""),
});

/** Gliederung des Artikels für den Prompt (Überschriften aus allen Inhaltsformaten). */
function outline(page: BlogPage) {
  const headings = [
    ...(page.serviceBlocks ?? []).map((block) => String((block as { heading?: unknown }).heading ?? "")),
    ...(page.blocks ?? []).map((block) => String((block as { title?: unknown; heading?: unknown }).heading ?? (block as { title?: unknown }).title ?? "")),
    ...page.sections.map((section) => section.titel),
  ];
  return headings.filter(Boolean).slice(0, 20);
}

/** Lässt die KI zum Artikel passende Anfrage-Texte schreiben und speichert sie am Blog. */
export async function generateBlogLeadCta(blogId: string) {
  const reference = getAdminDatabase().collection(BLOG_COLLECTION).doc(blogId);
  const snapshot = await reference.get();
  if (!snapshot.exists) throw new Error("Blogartikel nicht gefunden.");
  const page = { id: snapshot.id, ...snapshot.data() } as BlogPage;
  const serviceKey = blogServiceKey(page);
  const fallback = defaultBlogLeadTexts(serviceKey, page.cityName ?? "");

  const response = await generateGeminiJson({
    temperature: 0.5,
    timeoutMs: 30_000,
    maxOutputTokens: 1_024,
    thinkingBudget: 0,
    publicText: "write",
    systemInstruction: `Du schreibst Call-to-Actions für einen Ratgeber-Artikel der Umzugshelden (regionales Unternehmen aus dem Sauerland: Umzüge, Entrümpelung, Anstricharbeiten, Möbelmontage, Seniorenumzüge).
Ziel: Leser des Artikels sollen ein unverbindliches Angebot anfragen (Rückruf mit Name und Telefonnummer).
Die Texte müssen direkt an das Problem des Artikels anknüpfen (z. B. Artikel über Sperrmüll → „Sperrmüll loswerden, ohne selbst zu schleppen?“) und zur passenden Leistung führen.
- headlines: genau 3 unterschiedliche, kurze Zwischenüberschriften (max. 90 Zeichen), die im Artikel nach einzelnen Abschnitten erscheinen; vom Problem zur Lösung, gern als Frage.
- popupTitle: max. 70 Zeichen, nennt das konkrete Angebot.
- popupText: 1–2 Sätze, max. 220 Zeichen, was nach der Anfrage passiert (Rückruf, Details klären, unverbindliches Angebot).
- buttonLabel: 2–4 Wörter, max. 28 Zeichen, aktiv (z. B. „Angebot anfordern“).
Keine Preise, Prozente, Zeitangaben, Garantien, Erfahrungsjahre, Bewertungen oder Kontaktdaten. Deutsch, Sie-Form, keine Emojis.
Antworte ausschließlich als JSON: {"headlines":[string],"popupTitle":string,"popupText":string,"buttonLabel":string}`,
    prompt: JSON.stringify({
      title: page.titel,
      description: page.description,
      keywords: [page.primaryKeyword, ...(page.keywords ?? [])].filter(Boolean).slice(0, 8),
      city: page.cityName || null,
      service: serviceKey,
      outline: outline(page),
    }),
  });
  const parsed = leadCtaSchema.parse(response);
  const leadCta = {
    // Fehlende/aussortierte Überschriften mit Standardtexten auffüllen
    headlines: [...parsed.headlines, ...fallback.headlines].slice(0, 3),
    popupTitle: parsed.popupTitle || fallback.popupTitle,
    popupText: parsed.popupText || fallback.popupText,
    buttonLabel: parsed.buttonLabel || fallback.buttonLabel,
    generatedAt: Date.now(),
  };
  await writePage(
    { kind: "update", reference, data: { leadCta } },
    { trigger: "admin", actor: "Anfrage-Texte (KI)", reason: "Anfrage-Popup und Zwischen-Aufrufe passend zum Artikel erzeugt" },
  );
  return leadCta;
}

export async function generateBlogLeadCtaByPath(path: string) {
  const snapshot = await getAdminDatabase().collection(BLOG_COLLECTION).where("path", "==", path).limit(1).get();
  if (snapshot.empty) return null;
  return generateBlogLeadCta(snapshot.docs[0].id);
}
