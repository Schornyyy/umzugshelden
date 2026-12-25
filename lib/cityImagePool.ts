import "server-only";

import { DEFAULT_SERVICE_IMAGES, type LayoutImage } from "@/lib/cityDefaultImages";
import { getAdminDatabase } from "@/lib/firebaseAdmin";
import { rotateBy } from "@/utils/stableHash";
import { PROJECT_COLLECTION } from "@/lib/projects";
import { namesOtherTown } from "@/lib/cityPageLayout";
import { CITY_SERVICE_LABELS } from "@/lib/cityServiceSeo";
import { CITY_SERVICE_KEYS, type CityServiceKey } from "@/types/city/CityServicePage";

const SETTINGS_COLLECTION = "cityLocalizationSettings";

export type ProjectImageSource = {
  cityName: string;
  serviceKey: string;
  title: string;
  images: string[];
};

export async function loadProjectImages(): Promise<ProjectImageSource[]> {
  const snapshot = await getAdminDatabase().collection(PROJECT_COLLECTION).where("published", "==", true).get();
  return snapshot.docs.map((document) => ({
    cityName: String(document.get("cityName") || ""),
    serviceKey: String(document.get("serviceKey") || ""),
    title: String(document.get("previewTitle") || document.get("title") || "Projekt der Umzugshelden"),
    images: [document.get("thumbnailUrl"), ...(document.get("images") ?? [])].filter(
      (url): url is string => typeof url === "string" && Boolean(url),
    ),
  }));
}

export async function loadConfiguredImagePools(ownerId: string) {
  const snapshot = await getAdminDatabase().collection(SETTINGS_COLLECTION).doc(ownerId).get();
  return (snapshot.get("imagePools") ?? {}) as Partial<Record<CityServiceKey, string[]>>;
}

/**
 * Bildbeschreibung für ein Projektfoto aus einem anderen Ort: ehrlich, aber ohne den
 * fremden Ortsnamen – sonst steht z. B. „Hausauflösung Siegen“ auf der Olpe-Seite und
 * Google übernimmt das in den Suchtreffer.
 */
export function regionalProjectAlt(serviceKey: string): string {
  const label = CITY_SERVICE_LABELS[serviceKey as CityServiceKey];
  return label ? `${label} – Projekt der Umzugshelden aus der Region` : "Projekt der Umzugshelden aus der Region";
}

/**
 * Bilder für eine Stadt-/Stadt-Service-Seite: Projektbilder (gleiche Stadt zuerst),
 * im Admin gepflegte Pools und echte Standardfotos. Jede Stadt bekommt eine andere
 * Reihenfolge, damit Nachbarstädte nicht dieselben Bilder zeigen.
 */
export function buildCityImagePool(input: {
  cityName: string;
  serviceKey?: CityServiceKey;
  configuredPools: Partial<Record<CityServiceKey, string[]>>;
  projects: readonly ProjectImageSource[];
}): LayoutImage[] {
  const serviceKeys = input.serviceKey ? [input.serviceKey] : [...CITY_SERVICE_KEYS];
  const sameService = (project: ProjectImageSource) => serviceKeys.includes(project.serviceKey as CityServiceKey);
  const sameCity = (project: ProjectImageSource) => project.cityName === input.cityName;
  const toImages = (projects: readonly ProjectImageSource[]) =>
    projects.flatMap((project) => {
      // Projekttitel nur, wenn er keinen anderen Ort nennt („Umzug Attendorn – Siegen“ auf der Kreuztal-Seite)
      if (sameCity(project) && !namesOtherTown(project.title, input.cityName)) {
        return project.images.map((src) => ({ src, alt: project.title }));
      }
      const alt = regionalProjectAlt(project.serviceKey);
      return project.images.map((src) => ({ src, alt, regional: true }));
    });

  const matchingProjects = input.projects
    .filter(sameService)
    .sort((left, right) => Number(sameCity(right)) - Number(sameCity(left)));
  const configured = serviceKeys.flatMap((key) =>
    (input.configuredPools[key] ?? []).map((src) => ({ src, alt: `Einsatz der Umzugshelden in der Region` })),
  );
  const defaults = serviceKeys.flatMap((key) => DEFAULT_SERVICE_IMAGES[key]);
  // Fotos anderer Leistungen aus demselben Ort nur als Reserve hinten – ein Streich-Ratgeber
  // für Siegen soll kein Entrümpelungsfoto aus Siegen zeigen, solange es Streichfotos gibt.
  const otherLocal = toImages(input.projects.filter((project) => sameCity(project) && !sameService(project)));

  const seen = new Set<string>();
  const unique = (images: readonly LayoutImage[]) =>
    images.filter((image) => {
      if (seen.has(image.src)) return false;
      seen.add(image.src);
      return true;
    });
  const primary = unique([...toImages(matchingProjects), ...configured, ...defaults]);
  return [...rotateBy(primary, `${input.cityName}/${input.serviceKey ?? "stadt"}`), ...unique(otherLocal)];
}

export async function getCityImagePool(ownerId: string, cityName: string, serviceKey?: CityServiceKey) {
  const [configuredPools, projects] = await Promise.all([loadConfiguredImagePools(ownerId), loadProjectImages()]);
  return buildCityImagePool({ cityName, serviceKey, configuredPools, projects });
}
