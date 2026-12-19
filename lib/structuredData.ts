import {
  BUSINESS_DESCRIPTION,
  BUSINESS_HOURS,
  GOOGLE_BUSINESS_PROFILE_URL,
} from "@/lib/businessProfile";
import { cities } from "@/statics/Lists";
import type { FAQType } from "@/types/utils/FAQType";

/**
 * Gemeinsame Bausteine für strukturierte Daten (JSON-LD). Firma, Website und
 * Logo tragen auf allen Seiten dieselbe @id, damit Google sie als ein Objekt erkennt.
 */

export const SITE_URL = "https://www.umzugshelden.io";
export const WEBSITE_ID = `${SITE_URL}/#website`;
export const BUSINESS_ID = `${SITE_URL}/#business`;

const LOGO_ID = `${SITE_URL}/#logo`;
const LOGO_PATH = "/images/umzugshelden-logo.png";
const BUSINESS_IMAGE_PATH = "/images/Umzugsunternhemen_olpe.png";
const PHONE = "+4915168567708";
const EMAIL = "info@umzugshelden.io";

export type SchemaNode = Record<string, unknown>;
export type SchemaBreadcrumb = { name: string; path: string };

export function absoluteUrl(path: string) {
  return new URL(path, SITE_URL).toString();
}

/**
 * Entfernt Inline-Markdown (Überschriften, **fett**, __fett__, `code`, Links),
 * das auf der Seite als Formatierung gerendert wird. So steht im Schema
 * derselbe Text, den Besucher sehen.
 */
export function plainText(value: string) {
  return value
    .replace(/(^|\n)\s{0,3}#{1,6}\s+/gu, "$1")
    .replace(/\[([^\]\n]+)\]\([^)\s]*\)/gu, "$1")
    .replace(/\[([^\]\n]+)\]/gu, "$1")
    .replace(/\*\*([\s\S]+?)\*\*/gu, "$1")
    .replace(/__([\s\S]+?)__/gu, "$1")
    .replace(/`([^`\n]+)`/gu, "$1")
    .replace(/[ \t]{2,}/gu, " ")
    .trim();
}

export const OPENING_HOURS = [
  {
    "@type": "OpeningHoursSpecification",
    dayOfWeek: [...BUSINESS_HOURS.days],
    opens: BUSINESS_HOURS.opens,
    closes: BUSINESS_HOURS.closes,
  },
];

export const CONTACT_POINT = {
  "@type": "ContactPoint",
  contactType: "customer service",
  telephone: PHONE,
  email: EMAIL,
  availableLanguage: ["de"],
};

export function websiteNode(): SchemaNode {
  return {
    "@type": "WebSite",
    "@id": WEBSITE_ID,
    url: SITE_URL,
    name: "Umzugshelden",
    inLanguage: "de-DE",
    publisher: { "@id": BUSINESS_ID },
  };
}

export function businessNode(): SchemaNode {
  return {
    // Bewusst kein HousePainter: Anstricharbeiten ja, aber kein Malerbetrieb
    // (siehe lib/cityServiceContentPolicy.ts)
    "@type": "MovingCompany",
    "@id": BUSINESS_ID,
    name: "Umzugshelden",
    legalName: "Umzugshelden, Inhaber Muhammed Ali Güngör",
    description: BUSINESS_DESCRIPTION,
    url: SITE_URL,
    logo: {
      "@type": "ImageObject",
      "@id": LOGO_ID,
      url: absoluteUrl(LOGO_PATH),
      contentUrl: absoluteUrl(LOGO_PATH),
      width: 512,
      height: 512,
      caption: "Umzugshelden",
    },
    image: [{ "@id": LOGO_ID }, absoluteUrl(BUSINESS_IMAGE_PATH)],
    sameAs: [GOOGLE_BUSINESS_PROFILE_URL],
    hasMap: GOOGLE_BUSINESS_PROFILE_URL,
    telephone: PHONE,
    email: EMAIL,
    priceRange: "€€",
    founder: {
      "@type": "Person",
      name: "Muhammed Ali Güngör",
      jobTitle: "Inhaber",
    },
    address: {
      "@type": "PostalAddress",
      streetAddress: "In der Trift 1",
      postalCode: "57489",
      addressLocality: "Drolshagen",
      addressRegion: "Nordrhein-Westfalen",
      addressCountry: "DE",
    },
    areaServed: cities.map((area) => ({ "@type": "City", name: area })),
    contactPoint: CONTACT_POINT,
    openingHoursSpecification: OPENING_HOURS,
    currenciesAccepted: "EUR",
    knowsLanguage: ["de"],
  };
}

export function breadcrumbNode(
  url: string,
  breadcrumbs: readonly SchemaBreadcrumb[],
): SchemaNode {
  return {
    "@type": "BreadcrumbList",
    "@id": `${url}#breadcrumb`,
    itemListElement: breadcrumbs.map((breadcrumb, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: breadcrumb.name,
      item: absoluteUrl(breadcrumb.path),
    })),
  };
}

/** Fragen ohne Text fallen weg; ohne Fragen gibt es keinen Knoten. */
export function cleanFaqs(faqs: readonly FAQType[] | undefined) {
  return (faqs ?? []).filter((faq) => faq.question.trim() && faq.answer.trim());
}

export function faqQuestions(url: string, faqs: readonly FAQType[]) {
  return faqs.map((faq, index) => ({
    "@type": "Question",
    "@id": `${url}#faq-question-${index + 1}`,
    name: plainText(faq.question),
    acceptedAnswer: { "@type": "Answer", text: plainText(faq.answer) },
  }));
}

/** Einfache Seite (Kontakt, FAQ, Übersicht) mit Firma, Website und Breadcrumbs. */
export function pageGraph(input: {
  type: "WebPage" | "ContactPage" | "FAQPage" | "CollectionPage";
  path: string;
  name: string;
  description?: string;
  breadcrumbs: readonly SchemaBreadcrumb[];
  mainEntity?: unknown;
}): SchemaNode[] {
  const url = absoluteUrl(input.path);
  return [
    websiteNode(),
    businessNode(),
    {
      "@type": input.type,
      "@id": `${url}#webpage`,
      url,
      name: input.name,
      ...(input.description ? { description: input.description } : {}),
      inLanguage: "de-DE",
      isPartOf: { "@id": WEBSITE_ID },
      about: { "@id": BUSINESS_ID },
      breadcrumb: { "@id": `${url}#breadcrumb` },
      ...(input.mainEntity ? { mainEntity: input.mainEntity } : {}),
    },
    breadcrumbNode(url, input.breadcrumbs),
  ];
}

/** Seite mit Liste (Blog-Kategorie, Projekte, Städte). */
export function collectionPageGraph(input: {
  path: string;
  name: string;
  description?: string;
  breadcrumbs: readonly SchemaBreadcrumb[];
  items?: readonly { name: string; path: string }[];
}): SchemaNode[] {
  const { items, ...page } = input;
  return pageGraph({
    ...page,
    type: "CollectionPage",
    mainEntity: items?.length
      ? {
          "@type": "ItemList",
          numberOfItems: items.length,
          itemListElement: items.map((item, index) => ({
            "@type": "ListItem",
            position: index + 1,
            name: item.name,
            url: absoluteUrl(item.path),
          })),
        }
      : undefined,
  });
}

/** Ratgeber-Artikel oder Projektbericht, verfasst und veröffentlicht von der Firma. */
export function articleGraph(input: {
  type: "BlogPosting" | "Article";
  path: string;
  headline: string;
  description: string;
  image?: string;
  datePublished: number;
  dateModified: number;
  breadcrumbs: readonly SchemaBreadcrumb[];
  section?: string;
  keywords?: readonly string[];
  about?: SchemaNode;
}): SchemaNode[] {
  const url = absoluteUrl(input.path);
  const published = new Date(input.datePublished || input.dateModified);
  const modified = new Date(Math.max(input.dateModified, input.datePublished));
  return [
    websiteNode(),
    businessNode(),
    {
      "@type": "WebPage",
      "@id": `${url}#webpage`,
      url,
      name: input.headline,
      inLanguage: "de-DE",
      isPartOf: { "@id": WEBSITE_ID },
      breadcrumb: { "@id": `${url}#breadcrumb` },
    },
    {
      "@type": input.type,
      "@id": `${url}#article`,
      headline: input.headline,
      description: input.description,
      ...(input.image ? { image: absoluteUrl(input.image) } : {}),
      datePublished: published.toISOString(),
      dateModified: modified.toISOString(),
      inLanguage: "de-DE",
      author: { "@type": "Organization", name: "Umzugshelden", url: SITE_URL },
      publisher: { "@id": BUSINESS_ID },
      mainEntityOfPage: { "@id": `${url}#webpage` },
      isPartOf: { "@id": WEBSITE_ID },
      ...(input.section ? { articleSection: input.section } : {}),
      ...(input.keywords?.length ? { keywords: input.keywords.join(", ") } : {}),
      ...(input.about ? { about: input.about } : {}),
    },
    breadcrumbNode(url, input.breadcrumbs),
  ];
}
