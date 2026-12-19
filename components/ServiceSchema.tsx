import JsonLd, { schemaDocument } from "@/components/JsonLd";
import {
  absoluteUrl,
  breadcrumbNode,
  BUSINESS_ID,
  businessNode,
  cleanFaqs,
  CONTACT_POINT,
  faqQuestions,
  OPENING_HOURS,
  plainText,
  SITE_URL,
  WEBSITE_ID,
  websiteNode,
  type SchemaBreadcrumb,
  type SchemaNode,
} from "@/lib/structuredData";
import { cities, cityCoordinates } from "@/statics/Lists";
import type { FAQType } from "@/types/utils/FAQType";

type ServiceSchemaProps = {
  name: string;
  description: string;
  path: string;
  serviceType: string;
  city?: string;
  region?: string;
  areaServed?: readonly string[];
  image?: string;
  imageAlt?: string;
  alternateNames?: readonly string[];
  offers?: readonly string[];
  breadcrumbs?: readonly SchemaBreadcrumb[];
  dateModified?: string;
  faqs?: readonly FAQType[];
};

function uniqueText(values: readonly (string | undefined)[]) {
  return [
    ...new Set(
      values
        .map((value) => (value ? plainText(value) : undefined))
        .filter((value): value is string => Boolean(value)),
    ),
  ];
}

function createCityArea(name: string, region?: string) {
  const coordinates = cityCoordinates[name];

  return {
    "@type": "City",
    name,
    ...(region
      ? {
          containedInPlace: {
            "@type": "AdministrativeArea",
            name: region,
          },
        }
      : {}),
    ...(coordinates
      ? {
          geo: {
            "@type": "GeoCoordinates",
            latitude: coordinates.lat,
            longitude: coordinates.lng,
          },
        }
      : {}),
  };
}

/**
 * Bewertungen werden bewusst nicht ausgezeichnet: Google zeigt für Bewertungen
 * der eigenen Firma auf der eigenen Website keine Sterne und untersagt,
 * Bewertungen anderer Plattformen (auch Google selbst) zu übernehmen.
 */
export function buildServiceSchema({
  name,
  description,
  path,
  serviceType,
  city,
  region,
  areaServed,
  image,
  imageAlt,
  alternateNames,
  offers,
  breadcrumbs,
  dateModified,
  faqs,
}: ServiceSchemaProps) {
  const url = absoluteUrl(path);
  const webpageId = `${url}#webpage`;
  const serviceId = `${url}#service`;
  const imageId = `${url}#primaryimage`;
  const offerCatalogId = `${url}#offer-catalog`;
  const imageUrl = image ? absoluteUrl(image) : undefined;
  const localAreaNames = uniqueText([city, ...(areaServed ?? [])]);
  const effectiveAreaNames = localAreaNames.length ? localAreaNames : cities;
  const localAreas = effectiveAreaNames.map((area) =>
    createCityArea(area, area === city ? region : undefined),
  );
  const serviceAreas = [
    ...localAreas,
    ...(region ? [{ "@type": "AdministrativeArea", name: region }] : []),
  ];
  const cleanAlternateNames = uniqueText(alternateNames ?? []);
  const cleanOffers = uniqueText(offers ?? []);
  const questions = cleanFaqs(faqs);
  const graph: SchemaNode[] = [
    websiteNode(),
    {
      "@type": "WebPage",
      "@id": webpageId,
      url,
      name,
      description,
      inLanguage: "de-DE",
      isPartOf: { "@id": WEBSITE_ID },
      about: { "@id": serviceId },
      mainEntity: { "@id": serviceId },
      ...(dateModified ? { dateModified } : {}),
      ...(imageUrl ? { primaryImageOfPage: { "@id": imageId } } : {}),
      ...(breadcrumbs?.length ? { breadcrumb: { "@id": `${url}#breadcrumb` } } : {}),
    },
    businessNode(),
    {
      "@type": "Service",
      "@id": serviceId,
      name,
      ...(cleanAlternateNames.length
        ? { alternateName: cleanAlternateNames }
        : {}),
      serviceType,
      category: serviceType,
      description,
      url,
      mainEntityOfPage: { "@id": webpageId },
      ...(imageUrl ? { image: { "@id": imageId } } : {}),
      provider: { "@id": BUSINESS_ID },
      areaServed: serviceAreas,
      termsOfService: `${SITE_URL}/agb`,
      hoursAvailable: OPENING_HOURS,
      availableChannel: {
        "@type": "ServiceChannel",
        serviceUrl: url,
        servicePhone: CONTACT_POINT,
      },
      ...(cleanOffers.length
        ? { hasOfferCatalog: { "@id": offerCatalogId } }
        : {}),
    },
    ...(imageUrl
      ? [
          {
            "@type": "ImageObject",
            "@id": imageId,
            url: imageUrl,
            contentUrl: imageUrl,
            ...(imageAlt ? { name: imageAlt, caption: imageAlt } : {}),
            inLanguage: "de-DE",
          },
        ]
      : []),
    ...(cleanOffers.length
      ? [
          {
            "@type": "OfferCatalog",
            "@id": offerCatalogId,
            name: `${serviceType} Leistungen`,
            url,
            itemListElement: cleanOffers.map((offer, index) => ({
              "@type": "Offer",
              "@id": `${url}#offer-${index + 1}`,
              name: offer,
              url,
              seller: { "@id": BUSINESS_ID },
              itemOffered: {
                "@type": "Service",
                "@id": `${url}#offered-service-${index + 1}`,
                name: offer,
                serviceType: offer,
                provider: { "@id": BUSINESS_ID },
                areaServed: serviceAreas,
              },
            })),
          },
        ]
      : []),
    ...(breadcrumbs?.length ? [breadcrumbNode(url, breadcrumbs)] : []),
    ...(questions.length
      ? [
          {
            "@type": "FAQPage",
            "@id": `${url}#faq`,
            url,
            inLanguage: "de-DE",
            isPartOf: { "@id": webpageId },
            mainEntity: faqQuestions(url, questions),
          },
        ]
      : []),
  ];

  return schemaDocument(graph);
}

export default function ServiceSchema(props: ServiceSchemaProps) {
  return <JsonLd graph={buildServiceSchema(props)["@graph"]} />;
}
