import type { BlogPage } from "@/types/blog/BlogPage";
import type { CityServiceKey } from "@/types/city/CityServicePage";

/**
 * Anfrage-Elemente für Blogartikel: welche Leistung passt zum Artikel und mit
 * welchen Texten wird zur Anfrage geführt. Bevorzugt die KI-Texte des Artikels
 * (BlogPage.leadCta), sonst passende Standardtexte je Leistung.
 */

export type BlogLeadCtaTexts = {
  /** Überschriften der Zwischen-CTAs im Artikel (der Reihe nach verwendet). */
  headlines: string[];
  popupTitle: string;
  popupText: string;
  buttonLabel: string;
};

export type BlogLeadFocus = BlogLeadCtaTexts & {
  serviceKey: CityServiceKey;
  serviceLabel: string;
  cityName: string;
  source: string;
  trackingSource: string;
};

const SERVICE_LABELS: Record<CityServiceKey, string> = {
  umzugsservice: "Umzug",
  entruempelung: "Entrümpelung",
  anstricharbeiten: "Anstricharbeiten",
  "moebel-service": "Möbelmontage",
  "senior-umzug": "Seniorenumzug",
};

/** Themenwörter → Leistung (Reihenfolge = Vorrang). */
const TOPIC_RULES: Array<[RegExp, CityServiceKey]> = [
  [/senior|pflegeheim|betreutes wohnen|altersgerecht/iu, "senior-umzug"],
  [/entrümpel|entruempel|sperrmüll|sperrmuell|haushaltsauflös|wertstoffhof|entsorg|messie|nachlass|keller räumen|dachboden/iu, "entruempelung"],
  [/streich|anstrich|maler|farbe|tapez|renovier|wände|schönheitsrep/iu, "anstricharbeiten"],
  [/möbel|moebel|montage|küche|kueche|schrank|aufbau|abbau/iu, "moebel-service"],
];

const CATEGORY_SERVICE: Record<string, CityServiceKey> = {
  umzug: "umzugsservice",
  "entrümpelung": "entruempelung",
  streicharbeit: "anstricharbeiten",
};

export function blogServiceKey(page: Pick<BlogPage, "serviceKey" | "mainCategory" | "titel" | "keywords" | "primaryKeyword">): CityServiceKey {
  // Das Thema des Artikels zählt zuerst: generierte Blogs tragen oft pauschal "umzugsservice".
  // Titel vor Haupt-Keyword vor Neben-Keywords – ein Neben-Keyword wie „… für Senioren“
  // macht aus einem Entrümpelungs-Ratgeber keinen Seniorenumzug.
  for (const source of [page.titel, page.primaryKeyword, ...(page.keywords ?? [])]) {
    const match = source ? TOPIC_RULES.find(([pattern]) => pattern.test(source)) : undefined;
    if (match) return match[1];
  }
  return page.serviceKey ?? CATEGORY_SERVICE[page.mainCategory] ?? "umzugsservice";
}

/** Standardtexte je Leistung (ohne erfundene Zusagen; Rückruf-Versprechen kommt aus leadContact). */
export function defaultBlogLeadTexts(serviceKey: CityServiceKey, cityName: string): BlogLeadCtaTexts {
  const city = cityName ? ` in ${cityName}` : "";
  const texts: Record<CityServiceKey, BlogLeadCtaTexts> = {
    umzugsservice: {
      headlines: [`Umzug${city} geplant? Wir übernehmen das für Sie.`, "Umzug in Planung? Wir erstellen Ihnen ein unverbindliches Angebot.", `Ihr Umzug${city} – persönlich geplant, sauber erledigt.`],
      popupTitle: `Angebot für Ihren Umzug${city}`,
      popupText: "Nennen Sie uns Name und Telefonnummer – wir rufen zurück, klären die Details und erstellen Ihr unverbindliches Angebot.",
      buttonLabel: "Umzugsangebot erhalten",
    },
    entruempelung: {
      headlines: [`Keine Lust auf Sperrmüll und Schleppen? Wir entrümpeln${city}.`, "Keller, Dachboden oder ganze Wohnung – wir räumen für Sie.", `Entrümpelung${city}: jetzt Angebot anfordern.`],
      popupTitle: `Angebot für Ihre Entrümpelung${city}`,
      popupText: "Wir räumen, sortieren und entsorgen fachgerecht. Name und Telefonnummer genügen – wir melden uns für Ihr unverbindliches Angebot.",
      buttonLabel: "Entrümpelungsangebot erhalten",
    },
    anstricharbeiten: {
      headlines: ["Frische Wände ohne eigenen Aufwand? Wir streichen für Sie.", `Anstricharbeiten${city} – jetzt Angebot anfordern.`, "Renovierung vor dem Ein- oder Auszug? Wir übernehmen das."],
      popupTitle: `Angebot für Ihre Anstricharbeiten${city}`,
      popupText: "Name und Telefonnummer genügen – wir besprechen Räume und Wünsche und erstellen Ihr unverbindliches Angebot.",
      buttonLabel: "Angebot für Anstricharbeiten",
    },
    "moebel-service": {
      headlines: ["Möbel ab- oder aufbauen lassen? Wir packen mit an.", `Möbelmontage${city} – jetzt Angebot anfordern.`, "Küche, Schrank oder ganze Wohnung – wir montieren für Sie."],
      popupTitle: `Angebot für Ihre Möbelmontage${city}`,
      popupText: "Sagen Sie uns kurz, worum es geht – wir rufen zurück und erstellen Ihr unverbindliches Angebot.",
      buttonLabel: "Montage-Angebot erhalten",
    },
    "senior-umzug": {
      headlines: ["Umzug für Eltern oder Großeltern? Wir begleiten Sie mit Ruhe.", `Seniorenumzug${city} – persönlich und rücksichtsvoll.`, "Vom Packen bis zum Einräumen – alles aus einer Hand."],
      popupTitle: `Angebot für einen Seniorenumzug${city}`,
      popupText: "Name und Telefonnummer genügen – wir nehmen uns Zeit für ein persönliches Gespräch und erstellen Ihr unverbindliches Angebot.",
      buttonLabel: "Persönliches Angebot erhalten",
    },
  };
  return texts[serviceKey];
}

export function blogLeadFocus(page: BlogPage): BlogLeadFocus {
  const serviceKey = blogServiceKey(page);
  const cityName = page.cityName ?? "";
  const defaults = defaultBlogLeadTexts(serviceKey, cityName);
  const custom = page.leadCta;
  return {
    serviceKey,
    serviceLabel: SERVICE_LABELS[serviceKey],
    cityName,
    source: `Blog: ${page.titel}`,
    trackingSource: `blog_${page.slug}`,
    headlines: custom?.headlines?.length ? custom.headlines : defaults.headlines,
    popupTitle: custom?.popupTitle || defaults.popupTitle,
    popupText: custom?.popupText || defaults.popupText,
    buttonLabel: custom?.buttonLabel || defaults.buttonLabel,
  };
}

/** Teilt Inhalte in Abschnitte, nach denen jeweils ein CTA folgt (alle `every` Elemente, max. `max`). */
export function splitForCtas<T>(items: readonly T[], every = 3, max = 3): T[][] {
  const chunks: T[][] = [];
  let current: T[] = [];
  items.forEach((item, index) => {
    current.push(item);
    const remaining = items.length - index - 1;
    // Kein CTA direkt vor dem Artikelende – dort folgt ohnehin das Formular
    if (current.length >= every && chunks.length < max && remaining >= 1) {
      chunks.push(current);
      current = [];
    }
  });
  if (current.length) chunks.push(current);
  return chunks;
}
