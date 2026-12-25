import { FIRM_LOCATION, FIXED_PRICE_GUARANTEE } from "@/lib/businessProfile";
import { SERVICE_RADIUS_KM } from "@/statics/Lists";

/**
 * Verbindlicher Schreibstil für alle KI-Texte, die Besucher oder Kunden lesen
 * (Ratgeber, Stadt- und Leistungsseiten, Landingpages, Projekte, CTAs, Angebote).
 * Wird über generateGeminiJson({ publicText }) an den Systemprompt gehängt.
 */
export const HUMAN_WRITING_STYLE = `SCHREIBSTIL (verbindlich für jeden Text, den Kunden lesen):
- Schreibe wie ein erfahrener Fachmann aus dem Handwerk, der einen Kunden ehrlich berät: sachlich, freundlich, kompetent, menschlich. Keine Werbesprache.
- Keine Superlative und Übertreibungen: nicht „beste/r“, „perfekt“, „erstklassig“, „unschlagbar“, „einzigartig“, „rundum sorglos“, „absolut“, „garantiert stressfrei“, „im Handumdrehen“, „kinderleicht“, „100 %“, „Top-Qualität“, „Rundum-Service“.
- Keine typischen KI-Floskeln: „In der heutigen (schnelllebigen) Zeit“, „Tauchen Sie ein“, „Entdecken Sie“, „Egal ob … oder …“ als Einstieg, „Wir verstehen, dass …“, „nahtlos“, „ganzheitlich“, „maßgeschneidert“, „auf Ihre Bedürfnisse zugeschnitten“, „Ihr Partner für …“, „eine Reise“, „Zusammenfassend lässt sich sagen“, „Es ist wichtig zu beachten“, „Nicht zuletzt“.
- Keine Dreierketten aus Werbe-Adjektiven („schnell, zuverlässig und günstig“), keine rhetorischen Fragen als Absatzeinstieg, keine Ausrufezeichen im Fließtext, keine Emojis, Gedankenstriche sparsam.
- Konkret statt allgemein: Was passiert, wie lange dauert es ungefähr, wovon hängt der Preis ab, was muss der Kunde selbst erledigen, wann lohnt sich etwas nicht. Grenzen und Aufwand ehrlich benennen.
- Nur belegbare Aussagen: keine erfundenen Zahlen, Preise, Garantien, Zertifikate, Auszeichnungen, Erfahrungsjahre, Öffnungszeiten oder Kundenzahlen.
- Belegte Firmenangaben, die genannt werden dürfen: ${FIXED_PRICE_GUARANTEE} Firmensitz ${FIRM_LOCATION}, Einsatzgebiet Kreis Olpe und ${SERVICE_RADIUS_KM} km Umkreis. Andere Garantien nie behaupten.
- Natürliche, abwechslungsreiche Sätze, überwiegend kurz bis mittellang, Sie-Form. Keywords natürlich einbauen, nie stopfen oder in jedem Absatz wiederholen.
- Call-to-Actions ruhig und einladend („Fragen Sie unverbindlich an“), nicht drängend („Jetzt sofort zuschlagen!“).`;

/** Zusatz für Qualitätsprüfungen: Stilverstöße sind Mängel. */
export const HUMAN_WRITING_REVIEW = `${HUMAN_WRITING_STYLE}
PRÜFE den Text zusätzlich auf diese Stilregeln. Superlative, Werbefloskeln, typische KI-Formulierungen und unbelegte Versprechen sind Mängel und müssen als Problem mit konkreter Textstelle gemeldet werden.`;

/** Wörter/Floskeln, die in generierten Texten auffallen (für Tests und schnelle Prüfungen). */
const AI_PHRASES = [
  /\bin der heutigen (?:schnelllebigen )?zeit\b/iu,
  /\btauchen sie ein\b/iu,
  /\bentdecken sie\b/iu,
  /\bnahtlos/iu,
  /\bganzheitlich/iu,
  /\bmaßgeschneidert/iu,
  /\brundum[- ]sorglos/iu,
  /\bunschlagbar/iu,
  /\berstklassig/iu,
  /\bim handumdrehen\b/iu,
  /\bkinderleicht\b/iu,
  /\bzusammenfassend lässt sich sagen\b/iu,
  /\bes ist wichtig zu beachten\b/iu,
];

/** Fundstellen typischer KI-/Werbeformulierungen in einem Text. */
export function findAiPhrases(text: string): string[] {
  return AI_PHRASES.flatMap((pattern) => {
    const match = text.match(pattern);
    return match ? [match[0]] : [];
  });
}
