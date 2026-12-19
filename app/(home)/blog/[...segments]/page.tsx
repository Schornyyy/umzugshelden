import {
  getPublicBlogPageByPath,
  getPublicBlogSubcategory,
  listPublicBlogPages,
  listPublicBlogPagesBySubcategory,
  listPublicBlogSubcategories,
} from "@/lib/blogPublicData";
import { BlogBlocksRenderer } from "@/components/blog/BlogBlockRenderer";
import JsonLd from "@/components/JsonLd";
import CityServiceBlocksRenderer from "@/components/city/CityServiceBlocksRenderer";
import CallbackLeadForm from "@/components/leads/CallbackLeadForm";
import InlineLeadCta from "@/components/leads/InlineLeadCta";
import MobileStickyCta from "@/components/leads/MobileStickyCta";
import ScrollOfferPopup from "@/components/leads/ScrollOfferPopup";
import { RichTextRender } from "@/components/RichTextRender";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { normalizeBlogPageSettings } from "@/lib/blogBuilder";
import { blogLeadFocus, splitForCtas } from "@/lib/blogLeadCta";
import { LEAD_FORM_ANCHOR } from "@/lib/leadContact";
import { buildCityServiceRenderContext } from "@/lib/cityServiceRenderContext";
import { cityServiceSearchPhrase } from "@/lib/cityServiceSeo";
import { articleGraph, collectionPageGraph } from "@/lib/structuredData";
import { cities } from "@/statics/Lists";
import { slugify } from "@/utils/slugify";
import type { AdminBlogMainCategory } from "@/types/blog/AdminBlogCategory";
import type { BlogPage } from "@/types/blog/BlogPage";
import type { CityServiceBlock } from "@/types/city/CityServicePage";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Fragment, type ReactNode } from "react";

export const dynamic = "force-dynamic";

const MAIN_CATEGORY_INFO: Record<
  AdminBlogMainCategory,
  { label: string; description: string }
> = {
  umzug: {
    label: "Umzug",
    description: "Planung, Vorbereitung und praktische Tipps für den Umzug",
  },
  streicharbeit: {
    label: "Streicharbeiten",
    description: "Wissen rund um Renovierung, Farben und saubere Übergaben",
  },
  ratgeber: { label: "Ratgeber", description: "Guides, Hilfe & Wissen" },
  entrümpelung: {
    label: "Entrümpelung",
    description: "Tipps für Haushaltsauflösung, Entsorgung und Werterhalt",
  },
};

type Props = {
  params: Promise<{ segments: string[] }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { segments } = await params;
  const page = await getPublicBlogPageByPath(segments.join("/"));
  if (page) {
    const description = page.meta_description || page.description.slice(0, 155);
    return {
      title: page.titel,
      description,
      keywords: page.keywords,
      openGraph: {
        title: page.titel,
        description,
        type: "article",
        images: page.thumbnailUrl
          ? [{ url: page.thumbnailUrl, alt: page.titel }]
          : undefined,
      },
      twitter: {
        card: "summary_large_image",
        title: page.titel,
        description,
        images: page.thumbnailUrl ? [page.thumbnailUrl] : undefined,
      },
    };
  }

  if (segments.length === 1) {
    const info = MAIN_CATEGORY_INFO[segments[0] as AdminBlogMainCategory];
    if (info) return { title: `${info.label} | Blog`, description: info.description };
  }

  if (segments.length === 2) {
    const subcategory = await getPublicBlogSubcategory(
      segments[1],
      segments[0] as AdminBlogMainCategory,
    );
    if (subcategory?.mainCategory === segments[0]) {
      return {
        title: `${subcategory.name} | Blog`,
        description: `Tipps, Wissen und Beiträge rund um ${subcategory.name}.`,
      };
    }
  }

  return { title: "Blogseite nicht gefunden" };
}

function PageCard({ page }: { page: BlogPage }) {
  const href = `/blog/${page.path || `${page.mainCategory}/${page.subcategorySlug}/${page.slug}`}`;
  return (
    <li className='flex flex-col gap-3 rounded-lg border bg-white p-4'>
      {page.thumbnailUrl && (
        <div className='aspect-video overflow-hidden rounded-md bg-slate-100'>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={page.thumbnailUrl} alt={page.titel} className='h-full w-full object-cover' />
        </div>
      )}
      <h2 className='text-lg font-medium'><Link href={href}>{page.titel}</Link></h2>
      <p className='line-clamp-3 text-sm text-slate-600'>{page.description}</p>
      <Link href={href} className='mt-auto text-sm font-medium text-green-700 hover:underline'>
        Weiterlesen
      </Link>
    </li>
  );
}

async function LegacyOverview({ segments }: { segments: string[] }) {
  if (segments.length === 1) {
    const category = segments[0] as AdminBlogMainCategory;
    const info = MAIN_CATEGORY_INFO[category];
    if (!info) notFound();
    const subcategories = (await listPublicBlogSubcategories()).filter(
      (subcategory) => subcategory.mainCategory === category,
    );
    return (
      <main className='mx-auto max-w-5xl space-y-8 px-4 py-10'>
        <JsonLd
          graph={collectionPageGraph({
            path: `/blog/${category}`,
            name: info.label,
            description: info.description,
            breadcrumbs: [
              { name: "Startseite", path: "/" },
              { name: "Blog", path: "/blog" },
              { name: info.label, path: `/blog/${category}` },
            ],
            items: subcategories.map((subcategory) => ({
              name: subcategory.name,
              path: `/blog/${category}/${subcategory.slug}`,
            })),
          })}
        />
        <header className='space-y-2'>
          <h1 className='text-3xl font-semibold'>{info.label}</h1>
          <p className='text-slate-600'>{info.description}</p>
        </header>

        <ul className='grid gap-6 md:grid-cols-2 lg:grid-cols-3'>
          {subcategories.map((subcategory) => (
            <li key={subcategory.id} className='rounded-lg border bg-white p-4'>
              <h2 className='text-lg font-medium'>{subcategory.name}</h2>
              <Link href={`/blog/${category}/${subcategory.slug}`} className='mt-3 inline-block text-sm text-green-700 hover:underline'>
                Beiträge ansehen
              </Link>
            </li>
          ))}
        </ul>
      </main>
    );
  }

  if (segments.length === 2) {
    const subcategory = await getPublicBlogSubcategory(
      segments[1],
      segments[0] as AdminBlogMainCategory,
    );
    if (!subcategory || subcategory.mainCategory !== segments[0]) notFound();
    const pages = (
      await listPublicBlogPagesBySubcategory(
        subcategory.slug,
        subcategory.mainCategory,
      )
    ).filter((page) => page.visible);
    const categoryPath = `/blog/${segments[0]}`;
    const subcategoryPath = `${categoryPath}/${subcategory.slug}`;
    return (
      <main className='mx-auto max-w-5xl space-y-8 px-4 py-10'>
        <JsonLd
          graph={collectionPageGraph({
            path: subcategoryPath,
            name: subcategory.name,
            description: `Tipps, Wissen und Beiträge rund um ${subcategory.name}.`,
            breadcrumbs: [
              { name: "Startseite", path: "/" },
              { name: "Blog", path: "/blog" },
              {
                name: MAIN_CATEGORY_INFO[subcategory.mainCategory]?.label || segments[0],
                path: categoryPath,
              },
              { name: subcategory.name, path: subcategoryPath },
            ],
            items: pages.map((page) => ({
              name: page.titel,
              path: `/blog/${page.path || `${page.mainCategory}/${page.subcategorySlug}/${page.slug}`}`,
            })),
          })}
        />
        <nav className='text-xs text-slate-500'>
          <Link href='/blog'>Blog</Link> / <Link href={`/blog/${segments[0]}`}>{segments[0]}</Link> / {subcategory.name}
        </nav>
        <h1 className='text-3xl font-semibold'>{subcategory.name}</h1>
        {pages.length ? (
          <ul className='grid gap-6 md:grid-cols-2'>{pages.map((page) => <PageCard key={page.id} page={page} />)}</ul>
        ) : (
          <p className='text-sm text-slate-500'>Noch keine Beiträge vorhanden.</p>
        )}
      </main>
    );
  }

  notFound();
}

/** Vorschaubild oder erstes sichtbares Bild des Artikels – Google will ein Bild aus dem Inhalt. */
function articleImage(
  page: BlogPage,
  serviceBlocks: readonly CityServiceBlock[] | undefined,
): string | undefined {
  if (page.thumbnailUrl) return page.thumbnailUrl;
  if (serviceBlocks?.length) {
    for (const block of serviceBlocks) {
      if (!block.enabled) continue;
      if ((block.type === "hero" || block.type === "imageText") && block.image.trim()) {
        return block.image;
      }
    }
    return undefined;
  }
  if (page.blocks?.length) return page.blocks.find((block) => block.imageUrl?.trim())?.imageUrl;
  return page.sections?.find((section) => section.image?.trim())?.image;
}

async function BlogPageView({ page }: { page: BlogPage }) {
  const settings = normalizeBlogPageSettings(page.settings);
  const path = page.path || `${page.mainCategory}/${page.subcategorySlug}/${page.slug}`;
  const segments = path.split("/");
  const allPages = await listPublicBlogPages();
  const labels = new Map(allPages.map((item) => [item.path, item.titel]));
  const categoryLabel = (segment: string, index: number) =>
    (index === 0 ? MAIN_CATEGORY_INFO[segment as AdminBlogMainCategory]?.label : undefined) ||
    segment.replaceAll("-", " ");
  const breadcrumbs = [
    { name: "Startseite", path: "/" },
    { name: "Blog", path: "/blog" },
    ...segments.slice(0, -1).map((segment, index) => {
      const currentPath = segments.slice(0, index + 1).join("/");
      return { name: labels.get(currentPath) || categoryLabel(segment, index), path: `/blog/${currentPath}` };
    }),
    { name: page.titel, path: `/blog/${path}` },
  ];
  const contentWidthClass = {
    narrow: "max-w-4xl",
    normal: "max-w-6xl",
    wide: "max-w-7xl",
  }[settings.contentWidth];
  const cityName = page.cityName || "Olpe";
  const serviceKey = page.serviceKey || "umzugsservice";
  const { localSeo, context: serviceContext } = buildCityServiceRenderContext({
    cityName,
    serviceKey,
    primaryKeyword: page.keywords?.[0],
  });
  // Kontakt kommt einheitlich als Rückruf-Formular am Artikelende (Ziel aller CTAs)
  const renderedServiceBlocks = page.serviceBlocks?.filter(
    (block) => block.type !== "cta" && block.type !== "contact",
  );
  const lead = blogLeadFocus(page);
  // Ratgeber mit Ortsbezug verweisen sichtbar auf die passende Leistungsseite vor Ort
  const localServiceCity = page.cityName ? cities.find((city) => city === page.cityName) : undefined;
  const localServiceLink = localServiceCity
    ? {
        href: `/stadt/${slugify(localServiceCity)}/${lead.serviceKey}`,
        label: cityServiceSearchPhrase(lead.serviceKey, localServiceCity),
      }
    : null;
  let ctaIndex = 0;
  /** Inhalt in Abschnitte teilen und dazwischen passende Anfrage-Blöcke zeigen. */
  const withCtas = <T,>(items: readonly T[], render: (chunk: T[]) => ReactNode) =>
    splitForCtas(items).map((chunk, index, chunks) => (
      <Fragment key={index}>
        {render(chunk)}
        {index < chunks.length - 1 && (
          <InlineLeadCta heading={lead.headlines[ctaIndex++ % lead.headlines.length]} buttonLabel={lead.buttonLabel} trackingLabel='Blog-CTA' />
        )}
      </Fragment>
    ));

  return (
    <div
      className={`min-h-screen px-3 py-8 sm:px-6 sm:py-12 ${settings.fontFamily === "serif" ? "font-serif" : "font-sans"}`}
      style={{ backgroundColor: settings.pageBackground, color: settings.textColor }}>
      <article
        className={`${contentWidthClass} mx-auto flex flex-col gap-12 overflow-hidden`}
        style={{ backgroundColor: settings.contentBackground }}>
        <header className='mx-auto w-full max-w-4xl space-y-5 px-5 pb-10 pt-6 text-center sm:px-10 sm:pt-10'>
          {settings.showBreadcrumbs && (
            <nav className='mb-10 flex flex-wrap justify-center gap-1 text-xs opacity-70'>
              <Link href='/blog'>Blog</Link>
              {segments.map((segment, index) => {
                const currentPath = segments.slice(0, index + 1).join("/");
                const isCurrent = index === segments.length - 1;
                return (
                  <span key={currentPath} className='flex gap-1'>
                    <span>/</span>
                    {isCurrent ? (
                      <span className='font-medium'>{page.titel}</span>
                    ) : (
                      <Link href={`/blog/${currentPath}`} className='hover:underline'>
                        {labels.get(currentPath) || segment.replaceAll("-", " ")}
                      </Link>
                    )}
                  </span>
                );
              })}
            </nav>
          )}
          <h1 className='text-3xl font-bold tracking-tight sm:text-4xl' style={{ color: settings.headingColor }}>
            {page.titel}
          </h1>
          <p className='mx-auto max-w-2xl text-sm leading-6 opacity-80'>{page.description}</p>
          {settings.showThumbnail && page.thumbnailUrl && (
            <div className='mx-auto mt-8 aspect-video w-full max-w-3xl overflow-hidden rounded-md bg-slate-100'>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={page.thumbnailUrl} alt={page.titel} className='h-full w-full object-cover' />
            </div>
          )}
        </header>

        {localServiceLink && (
          <aside className='mx-auto -mt-6 w-full max-w-4xl px-5 sm:px-10'>
            <Link
              href={localServiceLink.href}
              className='block rounded-md border border-current/10 p-5 transition-opacity hover:opacity-80'
              style={{ borderColor: settings.headingColor }}>
              <span className='block text-xs font-semibold uppercase tracking-wide opacity-70'>Hilfe vor Ort</span>
              <span className='mt-1 block text-lg font-semibold underline underline-offset-4' style={{ color: settings.headingColor }}>
                {localServiceLink.label}
              </span>
              <span className='mt-1 block text-sm opacity-80'>Leistungen, Ablauf und Anfrage bei den Umzugshelden</span>
            </Link>
          </aside>
        )}

        {renderedServiceBlocks?.length ? (
          <CityServiceBlocksRenderer
            blocks={renderedServiceBlocks}
            cityName={cityName}
            citySlug={slugify(cityName)}
            serviceKey={serviceKey}
            context={serviceContext}
            localSeo={localSeo}
            leadFocus={{
              source: lead.source,
              trackingSource: lead.trackingSource,
              serviceLabel: lead.serviceLabel,
              ctaHeadings: lead.headlines,
              ctaButtonLabel: lead.buttonLabel,
              formPlacement: "none",
              maxCtas: 3,
            }}
          />
        ) : page.blocks?.length ? (
          withCtas(page.blocks, (chunk) => (
            <BlogBlocksRenderer blocks={chunk} accentColor={settings.accentColor} headingColor={settings.headingColor} />
          ))
        ) : (
          withCtas(page.sections, (chunk) => (
            <div className='mx-auto w-full max-w-4xl space-y-12 px-5 sm:px-10'>
              {chunk.map((section, index) => (
                <section key={`${section.titel}-${index}`} className='space-y-4'>
                  <h2 className='text-2xl font-semibold' style={{ color: settings.headingColor }}>{section.titel}</h2>
                  {section.image && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={section.image} alt={section.titel} className='w-full rounded object-cover' />
                  )}
                  <RichTextRender value={section.text} />
                </section>
              ))}
            </div>
          ))
        )}

        {!!page.faq?.length && (
          <section className='mx-auto w-full max-w-4xl space-y-4 px-5 py-8 sm:px-10'>
            <h2 className='text-2xl font-semibold' style={{ color: settings.headingColor }}>Häufige Fragen</h2>
            <Accordion type='single' collapsible className='rounded-md border bg-white px-3 text-slate-800'>
              {page.faq.map((entry, index) => (
                <AccordionItem key={`${entry.question}-${index}`} value={`faq-${index}`}>
                  <AccordionTrigger>{entry.question}</AccordionTrigger>
                  <AccordionContent><RichTextRender value={entry.answer} /></AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </section>
        )}

        <section className='mx-5 mb-10 rounded-xl bg-navy p-6 text-white md:mx-10 md:p-10'>
          <div id={LEAD_FORM_ANCHOR} className='mx-auto max-w-xl scroll-mt-24'>
            <CallbackLeadForm
              variant='dark'
              source={lead.source}
              trackingSource={lead.trackingSource}
              serviceLabel={lead.serviceLabel}
              cityName={lead.cityName || undefined}
              title={lead.popupTitle}
              description={lead.popupText}
            />
          </div>
        </section>
        <JsonLd
          graph={articleGraph({
            type: "BlogPosting",
            path: `/blog/${path}`,
            headline: page.titel,
            description: page.meta_description || page.description,
            image: articleImage(page, renderedServiceBlocks),
            datePublished: page.createdAt,
            dateModified: page.updatedAt,
            breadcrumbs,
            section: MAIN_CATEGORY_INFO[page.mainCategory]?.label,
            keywords: page.keywords,
          })}
        />
      </article>
      <ScrollOfferPopup
        title={lead.popupTitle}
        text={lead.popupText}
        buttonLabel={lead.buttonLabel}
        source={lead.source}
        trackingSource={lead.trackingSource}
        serviceLabel={lead.serviceLabel}
        cityName={lead.cityName || undefined}
      />
      <MobileStickyCta />
    </div>
  );
}

export default async function DynamicBlogPage({ params }: Props) {
  const { segments } = await params;
  const page = await getPublicBlogPageByPath(segments.join("/"));
  if (page) {
    return <BlogPageView page={page} />;
  }
  return <LegacyOverview segments={segments} />;
}
