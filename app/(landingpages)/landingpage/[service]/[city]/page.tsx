import CityServiceBlocksRenderer from "@/components/city/CityServiceBlocksRenderer";
import ServiceSchema from "@/components/ServiceSchema";
import { pickPageReviews } from "@/lib/cityPageLayout";
import { buildCityServiceRenderContext } from "@/lib/cityServiceRenderContext";
import {
  getCityServiceHeroImage,
  getResolvedCityServiceFaqs,
  getResolvedCityServiceOffers,
} from "@/lib/cityServiceStructuredData";
import {
  getPublicGoogleRating,
  getPublicReviewSettings,
} from "@/lib/reviewSettingsServer";
import { getNearbyCities } from "@/statics/Lists";
import { generationSiteUrl } from "@/lib/generationPagePolicy";
import { seoLandingPagePath } from "@/lib/seoLandingPages";
import { getPublishedSeoLandingPage } from "@/lib/seoLandingPageServer";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

export const revalidate = 3600;

type Props = {
  params: Promise<{ service: string; city: string }>;
};

async function loadPage({ params }: Props) {
  const { service, city } = await params;
  return getPublishedSeoLandingPage(
    decodeURIComponent(service),
    decodeURIComponent(city),
  );
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const page = await loadPage(props);
  if (!page) return {};
  return {
    title: page.metaTitle,
    description: page.metaDescription,
    keywords: page.keywords,
    alternates: {
      canonical: `${generationSiteUrl()}${seoLandingPagePath(page.keywordSlug, page.citySlug)}`,
    },
    openGraph: {
      title: page.metaTitle,
      description: page.metaDescription,
      type: "website",
    },
    robots: { index: true, follow: true },
  };
}

export default async function SeoCityLandingPage(props: Props) {
  const page = await loadPage(props);
  if (!page) notFound();
  const { localSeo, context } = buildCityServiceRenderContext({
    cityName: page.cityName,
    serviceKey: page.serviceKey,
    primaryKeyword: page.keyword,
  });
  const reviewSettings = await getPublicReviewSettings();
  const googleRating = await getPublicGoogleRating(reviewSettings);
  const path = seoLandingPagePath(page.keywordSlug, page.citySlug);
  const pageReviews = pickPageReviews(reviewSettings.reviews, `${page.keywordSlug}/${page.citySlug}`);
  const heroImage = getCityServiceHeroImage(page.blocks, context);
  const name = `${page.keyword} in ${page.cityName}`;

  return (
    <main>
      <ServiceSchema
        name={name}
        serviceType={page.keyword}
        description={page.metaDescription}
        path={path}
        city={page.cityName}
        region={localSeo.regionName}
        areaServed={getNearbyCities(page.cityName)
          .slice(0, 3)
          .map((city) => city.name)}
        image={heroImage?.image}
        imageAlt={heroImage?.imageAlt}
        offers={getResolvedCityServiceOffers(page.blocks, context)}
        breadcrumbs={[
          { name: "Startseite", path: "/" },
          { name: page.cityName, path: `/stadt/${encodeURIComponent(page.citySlug)}` },
          { name, path },
        ]}
        dateModified={new Date(page.updatedAt || page.createdAt).toISOString()}
        faqs={getResolvedCityServiceFaqs(page.blocks, context, localSeo)}
      />
      <CityServiceBlocksRenderer
        blocks={page.blocks}
        cityName={page.cityName}
        citySlug={page.citySlug}
        serviceKey={page.serviceKey}
        context={context}
        localSeo={localSeo}
        reviews={pageReviews}
        googleRating={googleRating}
        renderFaqSchema={false}
        leadFocus={{
          source: `SEO-Landingpage ${page.keyword} – ${page.cityName}`,
          trackingSource: "seo_landingpage",
          serviceLabel: page.keyword,
        }}
      />
    </main>
  );
}
