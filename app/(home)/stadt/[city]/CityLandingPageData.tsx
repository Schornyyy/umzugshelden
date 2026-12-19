import { getPublicCityServiceDescriptions, getPublicResolvedCityLandingPage } from "@/lib/cityPublicData";
import {
  getResolvedCityServiceFaqs,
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
import { getDefaultCityServiceName } from "@/lib/cityServiceDefaults";
import {
  assertCitySeoCoverage,
  getCityServiceSeoContent,
} from "@/lib/cityServiceSeo";
import {
  resolveCityServiceText,
  type CityServiceTemplateContext,
} from "@/lib/cityServiceTemplate";
import { cities, getNearbyCities, rawCities } from "@/statics/Lists";
import { CITY_SERVICE_KEYS } from "@/types/city/CityServicePage";
import { deslugify, slugify } from "@/utils/slugify";
import { redirect } from "next/navigation";

export type CityLandingRouteProps = {
  params: Promise<{ city: string }>;
};

function decodeCitySlug(value: string) {
  try {
    return decodeURIComponent(value.trim());
  } catch {
    return value.trim();
  }
}

function getCanonicalCityName(value: string) {
  return (
    rawCities.find(
      (city) => slugify(city).toLowerCase() === slugify(value).toLowerCase(),
    ) ?? value
  );
}

function joinGerman(values: readonly string[]) {
  if (values.length === 0) return "weitere Orte im Einsatzgebiet";
  if (values.length === 1) return values[0];
  return `${values.slice(0, -1).join(", ")} und ${values.at(-1)}`;
}

async function loadCityLandingData(cityParam: string) {
  const cityName = getCanonicalCityName(deslugify(decodeCitySlug(cityParam)));
  if (!rawCities.some((city) => slugify(city) === slugify(cityName))) {
    return null;
  }

  const citySlug = slugify(cityName);
  const [resolved, reviewSettings] = await Promise.all([
    getPublicResolvedCityLandingPage({
      cityName,
      citySlug,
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
    serviceKey: "umzugsservice",
    serviceName: "Umzugsservice",
    primaryKeyword: "Umzugsservice",
    nearbyCities,
    nearbyLimit,
  });
  const context: CityServiceTemplateContext = {
    city: cityName,
    service: "Umzugsservice",
    primaryKeyword: "Umzugsservice",
    region: localSeo.regionName,
    localIntro: localSeo.introText,
    nearbyCities: joinGerman(nearbyCityNames),
  };

  return {
    cityName,
    citySlug,
    resolved,
    localSeo,
    context,
    nearbyCityNames,
    reviews: reviewSettings.reviews,
    googleRating: await getPublicGoogleRating(reviewSettings),
  };
}

export function buildCityLandingStaticParams() {
  assertCitySeoCoverage(cities);
  return cities.map((city) => ({ city: slugify(city) }));
}

export default async function CityLandingPageData({
  params,
}: CityLandingRouteProps) {
  const { city } = await params;
  const data = await loadCityLandingData(city);
  if (!data || !data.resolved.page.published) redirect("/stadt");

  const path = `/stadt/${encodeURIComponent(data.citySlug)}`;
  const pageReviews = pickPageReviews(data.reviews, data.citySlug);
  const serviceSummaries = await getPublicCityServiceDescriptions(data.citySlug);
  // Schema und Seite nutzen dieselben, tatsächlich angezeigten Blöcke
  const layoutBlocks = composeCityPageLayout(data.resolved.blocks, {
    images: await getCityImagePool(process.env.NEXT_PUBLIC_OWNERID?.trim() || "default", data.cityName),
    cityName: data.cityName,
    serviceLabel: "Umzug & Service",
    aboutImage: ABOUT_IMAGE,
  });
  const faqs = getResolvedCityServiceFaqs(layoutBlocks, data.context, data.localSeo);
  return (
    <>
      <ServiceSchema
        name={`Umzugshelden in ${data.cityName}`}
        serviceType='Umzugs- und Renovierungsservice'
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
        offers={CITY_SERVICE_KEYS.map(getDefaultCityServiceName)}
        breadcrumbs={[
          { name: "Startseite", path: "/" },
          { name: data.cityName, path },
        ]}
        dateModified={getResolvedPageModifiedDate(data.resolved)}
        faqs={faqs}
      />
      <div data-page-content='true'>
      <CityServiceBlocksRenderer
        blocks={layoutBlocks}
        cityName={data.cityName}
        citySlug={data.citySlug}
        context={data.context}
        localSeo={data.localSeo}
        reviews={pageReviews}
        googleRating={data.googleRating}
        renderFaqSchema={false}
        serviceSummaries={serviceSummaries}
        leadFocus={{
          source: `Stadtseite ${data.cityName}`,
          trackingSource: "city_page",
          serviceLabel: "Umzug & Service",
        }}
      />
      </div>
      <MobileStickyCta />
      <div aria-hidden='true' className='h-20 sm:hidden' />
    </>
  );
}

export async function buildCityLandingMetadata({
  params,
}: CityLandingRouteProps) {
  const { city } = await params;
  const data = await loadCityLandingData(city);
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
  const url = `https://www.umzugshelden.io/stadt/${encodeURIComponent(data.citySlug)}`;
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
