import {
  cityContentModifiedDate,
  type CityServiceSeoContent,
} from "@/lib/cityServiceSeo";
import {
  resolveCityServiceText,
  type CityServiceTemplateContext,
} from "@/lib/cityServiceTemplate";
import type { CityServiceBlock } from "@/types/city/CityServicePage";
import type { FAQType } from "@/types/utils/FAQType";

/** Datum der letzten Inhaltsänderung – zählt die Vorlage mit, wenn die Seite deren Blöcke nutzt. */
export function getResolvedPageModifiedDate(resolved: {
  page: { updatedAt: number; inheritTemplate: boolean; blocks?: readonly unknown[] };
  template: { updatedAt: number };
}): string {
  const usesTemplate =
    resolved.page.inheritTemplate || !resolved.page.blocks?.length;
  return cityContentModifiedDate(
    resolved.page.updatedAt,
    usesTemplate ? resolved.template.updatedAt : undefined,
  );
}

/** Leistungsliste („Das ist enthalten“) einer Seite für den Angebotskatalog im Schema. */
export function getResolvedCityServiceOffers(
  blocks: readonly CityServiceBlock[],
  context: CityServiceTemplateContext,
): string[] {
  const features = blocks.find(
    (block) => block.id === "features" && block.type === "checkList" && block.enabled,
  );
  return features?.type === "checkList"
    ? features.items.map((item) => resolveCityServiceText(item, context))
    : [];
}

/** Bild des ersten sichtbaren Hero-Blocks – das Hauptbild der Seite. */
export function getCityServiceHeroImage(
  blocks: readonly CityServiceBlock[],
  context: CityServiceTemplateContext,
): { image: string; imageAlt: string } | null {
  const hero = blocks.find((block) => block.type === "hero" && block.enabled);
  if (hero?.type !== "hero" || !hero.image.trim()) return null;
  return {
    image: hero.image,
    imageAlt: resolveCityServiceText(hero.imageAlt, context),
  };
}

export function getResolvedCityServiceFaqs(
  blocks: readonly CityServiceBlock[],
  context: CityServiceTemplateContext,
  localSeo: CityServiceSeoContent,
): FAQType[] {
  return blocks.flatMap((block) => {
    if (!block.enabled || block.type !== "faq") return [];

    const faqs = block.items.map((item) => ({
      question: resolveCityServiceText(item.question, context),
      answer: resolveCityServiceText(item.answer, context),
    }));
    if (block.includeLocalQuestion) faqs.push(localSeo.localFaq);
    return faqs;
  });
}
