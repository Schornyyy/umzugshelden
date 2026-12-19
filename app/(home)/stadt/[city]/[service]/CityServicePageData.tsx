import { getPublicResolvedCityServicePage } from "@/lib/cityPublicData";
import {
  getResolvedCityServiceFaqs,
  getResolvedCityServiceOffers,
  getResolvedPageModifiedDate,
} from "@/lib/cityServiceStructuredData";
import {
  getPublicGoogleRating,
  getPublicReviewSettings,
} from "@/lib/reviewSettingsServer";
import { ABOUT_IMAGE } from "@/lib/cityDefaultImages";
import { getCityImagePool } from "@/lib/cityImagePool";
import { composeCityPageLayout, pickPageReviews } from "@/lib/cityPageLayout";
import CityServiceBlocksRenderer from "@/components/city/CityServiceBlocksRenderer";
import MobileStickyCta from "@/components/leads/MobileStickyCta";
import ServiceSchema from "@/components/ServiceSchema";
import {
  assertCitySeoCoverage,
  cityServiceSearchPhrase,
  getCityServiceSeoContent,
} from "@/lib/cityServiceSeo";
import {
  resolveCityServiceText,
  type CityServiceTemplateContext,
} from "@/lib/cityServiceTemplate";
import { cities, getNearbyCities, rawCities } from "@/statics/Lists";
import {
  CITY_SERVICE_KEYS,
  type CityServiceKey,
  type ResolvedCityServicePage,
} from "@/types/city/CityServicePage";
import { deslugify, slugify } from "@/utils/slugify";
import { redirect } from "next/navigation";

export type CityServiceRouteProps = {
  params: Promise<{ city: string; service: string }>;
};

function isAllowedCity(cityName: string) {
  return rawCities.some(
    (city) => slugify(city).toLowerCase() === slugify(cityName).toLowerCase(),
  );
}

function getCanonicalCityName(cityName: string) {
  return (
    rawCities.find(
      (city) => slugify(city).toLowerCase() === slugify(cityName).toLowerCase(),
    ) ?? cityName
  );
}

function isServiceKey(value: string): value is CityServiceKey {
  return (CITY_SERVICE_KEYS as readonly string[]).includes(value);
}

function decodeCitySlug(value: string) {
  try {
    return decodeURIComponent(value.trim());
  } catch {
    return value.trim();
  }
}

function joinGerman(values: readonly string[]) {
  if (values.length === 0) return "weitere Orte im Einsatzgebiet";
  if (values.length === 1) return values[0];
  return `${values.slice(0, -1).join(", ")} und ${values.at(-1)}`;
}

function buildPageContext(
  resolved: ResolvedCityServicePage,
  cityName: string,
  nearbyCityNames: readonly string[],
  regionName: string,
  localIntro: string,
): CityServiceTemplateContext {
  return {
    city: cityName,
    service: resolved.template.serviceName,
    primaryKeyword: resolved.template.primaryKeyword,
    region: regionName,
    localIntro,
    nearbyCities: joinGerman(nearbyCityNames),
  };
}

async function loadPageData(cityParam: string, serviceParam: string) {
  const cityName = getCanonicalCityName(deslugify(decodeCitySlug(cityParam)));
  const serviceKey = serviceParam.trim().toLowerCase();

  if (!isAllowedCity(cityName) || !isServiceKey(serviceKey)) return null;

  const citySlug = slugify(cityName);
  const [resolved, reviewSettings] = await Promise.all([
    getPublicResolvedCityServicePage({
      cityName,
      citySlug,
      serviceKey,
    }),
    getPublicReviewSettings(),
  ]);
  const nearbyCities = getNearbyCities(cityName);
  const localAreaBlock = resolved.blocks.find(
    (block) => block.type === "localArea" && block.enabled,
  );
  const nearbyLimit =
    localAreaBlock?.type === "localArea" ? localAreaBlock.nearbyLimit : 3;
  const nearbyCityNames = nearbyCities
    .map((nearby) => nearby.name)
    .slice(0, nearbyLimit);
  const localSeo = getCityServiceSeoContent({
    cityName,
    serviceKey,
    serviceName: resolved.template.serviceName,
    primaryKeyword: resolved.template.primaryKeyword,
    nearbyCities,
    nearbyLimit,
  });
  const context = buildPageContext(
    resolved,
    cityName,
    nearbyCityNames,
    localSeo.regionName,
    localSeo.introText,
  );

  return {
    cityName,
    citySlug,
    serviceKey,
    resolved,
    localSeo,
    context,
    nearbyCityNames,
    reviews: reviewSettings.reviews,
    googleRating: await getPublicGoogleRating(reviewSettings),
  };
}

export function buildCityServiceStaticParams() {
  assertCitySeoCoverage(cities);
  return cities.flatMap((city) =>
    CITY_SERVICE_KEYS.map((service) => ({
      city: slugify(city),
      service,
    })),
  );
}

export default async function CityServicePageData({
  params,
}: CityServiceRouteProps) {
  const { city, service } = await params;
  const data = await loadPageData(city, service);

  if (!data) redirect(`/stadt/${encodeURIComponent(city.trim())}`);
  if (!data.resolved.page.published) {
    redirect(`/stadt/${encodeURIComponent(data.citySlug)}`);
  }

  const path = `/stadt/${encodeURIComponent(data.citySlug)}/${data.serviceKey}`;
  const pageReviews = pickPageReviews(data.reviews, `${data.citySlug}/${data.serviceKey}`);
  // Schema und Seite nutzen dieselben, tatsächlich angezeigten Blöcke
  const layoutBlocks = composeCityPageLayout(data.resolved.blocks, {
    images: await getCityImagePool(process.env.NEXT_PUBLIC_OWNERID?.trim() || "default", data.cityName, data.serviceKey),
    cityName: data.cityName,
    serviceLabel: data.resolved.template.serviceName,
    aboutImage: ABOUT_IMAGE,
  });
  const faqs = getResolvedCityServiceFaqs(layoutBlocks, data.context, data.localSeo);

  return (
    <>
      <ServiceSchema
        name={`${data.resolved.template.serviceName} in ${data.cityName}`}
        serviceType={data.resolved.template.serviceName}
        description={resolveCityServiceText(
          // Meta-Beschreibung ist der geprüfte Kundentext; schemaDescription nur als Rückfall
          data.resolved.seo.description || data.resolved.seo.schemaDescription,
          data.context,
        )}
        path={path}
        city={data.cityName}
        region={data.localSeo.regionName}
        areaServed={data.nearbyCityNames}
        image={data.resolved.seo.image}
        imageAlt={resolveCityServiceText(
          data.resolved.seo.imageAlt,
          data.context,
        )}
        alternateNames={[cityServiceSearchPhrase(data.serviceKey, data.cityName)]}
        offers={getResolvedCityServiceOffers(layoutBlocks, data.context)}
        breadcrumbs={[
          { name: "Startseite", path: "/" },
          {
            name: data.cityName,
            path: `/stadt/${encodeURIComponent(data.citySlug)}`,
          },
          {
            name: `${data.resolved.template.serviceName} in ${data.cityName}`,
            path,
          },
        ]}
        dateModified={getResolvedPageModifiedDate(data.resolved)}
        faqs={faqs}
      />
      <div data-page-content='true'>
      <CityServiceBlocksRenderer
        blocks={layoutBlocks}
        cityName={data.cityName}
        citySlug={data.citySlug}
        serviceKey={data.serviceKey}
        context={data.context}
        localSeo={data.localSeo}
        reviews={pageReviews}
        googleRating={data.googleRating}
        renderFaqSchema={false}
        leadFocus={{
          source: `Stadtseite ${data.cityName} – ${data.resolved.template.serviceName}`,
          trackingSource: "city_service_page",
          serviceLabel: data.resolved.template.serviceName,
        }}
      />
      </div>
      <MobileStickyCta />
      <div aria-hidden='true' className='h-20 sm:hidden' />
    </>
  );
}

export async function buildCityServiceMetadata({
  params,
}: CityServiceRouteProps) {
  const { city, service } = await params;
  const data = await loadPageData(city, service);

  if (!data) return { title: "Umzugshelden" };

  const title = resolveCityServiceText(data.resolved.seo.title, data.context);
  const description = resolveCityServiceText(
    data.resolved.seo.description,
    data.context,
  );
  const imageAlt = resolveCityServiceText(
    data.resolved.seo.imageAlt,
    data.context,
  );
  const socialImage = new URL(
    data.resolved.seo.image,
    "https://www.umzugshelden.io",
  ).toString();
  const url = `https://www.umzugshelden.io/stadt/${encodeURIComponent(data.citySlug)}/${data.serviceKey}`;
  const keywords = data.resolved.seo.keywords.flatMap((keyword) => {
    const resolvedKeyword = resolveCityServiceText(keyword, data.context);
    return [
      `${resolvedKeyword} ${data.cityName}`,
      `${resolvedKeyword} in ${data.cityName}`,
    ];
  });

  return {
    title,
    description,
    keywords,
    robots: {
      index: data.resolved.page.published,
      follow: data.resolved.page.published,
      googleBot: {
        index: data.resolved.page.published,
        follow: data.resolved.page.published,
        "max-snippet": -1,
        "max-image-preview": "large" as const,
        "max-video-preview": -1,
      },
    },
    openGraph: {
      title,
      description,
      type: "website",
      locale: "de_DE",
      siteName: "Umzugshelden",
      url,
      images: [{ url: socialImage, alt: imageAlt }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [socialImage],
    },
    alternates: { canonical: url },
  };
}
