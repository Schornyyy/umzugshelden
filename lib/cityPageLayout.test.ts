import assert from "node:assert/strict";
import test from "node:test";
import { composeCityPageLayout, namesOtherTown, replacePlaceholderImages } from "./cityPageLayout";
import type { CityServiceBlock } from "@/types/city/CityServicePage";

const longText = Array.from({ length: 60 }, (_, index) => `Wort${index}`).join(" ");
const base = { enabled: true, tone: "white" as const, headingLevel: 2 as const };
const blocks: CityServiceBlock[] = [
  { ...base, id: "faq", type: "faq", heading: "FAQ", items: [], includeLocalQuestion: false },
  { ...base, id: "hero", type: "hero", title: "T", description: "D", image: "/images/hero.webp", imageAlt: "", formTitle: "F", formText: "F" },
  { ...base, id: "a", type: "intro", heading: "A", text: longText },
  { ...base, id: "b", type: "intro", heading: "B", text: "kurz" },
  { ...base, id: "c", type: "intro", heading: "C", text: longText },
  { ...base, id: "p", type: "process", heading: "Ablauf", steps: ["1", "2"] },
  { ...base, id: "x", type: "imageText", heading: "X", paragraphs: ["t"], image: "/images/image.png", imageAlt: "", imagePosition: "left" },
];
const images = ["/1.jpg", "/2.jpg", "/3.jpg", "/4.jpg"].map((src) => ({ src, alt: `Bild ${src}` }));

const result = composeCityPageLayout(blocks, {
  images,
  cityName: "Olpe",
  serviceLabel: "Umzugsservice",
  aboutImage: { src: "/team.jpg", alt: "Team" },
});

test("hero first, process and reviews before content, faq after content", () => {
  const ids = result.map((block) => block.id);
  assert.equal(ids[0], "hero");
  assert.ok(ids.indexOf("p") < ids.indexOf("a"));
  assert.ok(ids.indexOf("city-reviews") < ids.indexOf("a"));
  assert.ok(ids.indexOf("faq") > ids.indexOf("city-about"));
});

test("long text blocks get images, short ones stay text, placeholders are replaced", () => {
  const byId = new Map(result.map((block) => [block.id, block]));
  assert.equal(byId.get("a")?.type, "imageText");
  assert.equal(byId.get("b")?.type, "intro");
  const placeholder = byId.get("x");
  assert.ok(placeholder?.type === "imageText" && placeholder.image !== "/images/image.png");
  const imageSources = result.flatMap((block) => (block.type === "imageText" ? [block.image] : []));
  const contentImages = imageSources.filter((src) => src !== "/team.jpg");
  assert.equal(new Set(contentImages).size, contentImages.length, "kein Bild doppelt im Inhalt");
});

test("gallery and about section are added, nothing is removed", () => {
  assert.ok(result.some((block) => block.type === "gallery"));
  assert.ok(result.some((block) => block.id === "city-about"));
  for (const block of blocks) assert.ok(result.some((entry) => entry.id === block.id));
});

test("template blocks with a topic already covered by localized content are dropped", () => {
  const withDuplicates: CityServiceBlock[] = [
    { ...base, id: "ai-price", type: "intro", heading: "Was kostet ein Umzug in Olpe?", text: longText },
    { ...base, id: "tpl-price", type: "pricing", heading: "Was kostet {service} in {city}?", text: "t", factors: [], ctaTitle: "", ctaText: "", ctaLabel: "" },
    { ...base, id: "tpl-unique", type: "checkList", heading: "Auftrag in {city} gut vorbereiten", items: ["a"], columns: 2 },
    { ...base, id: "tpl-faq", type: "faq", heading: "Häufige Fragen zu {service}", items: [], includeLocalQuestion: true },
  ];
  const ids = composeCityPageLayout(withDuplicates, {
    images,
    cityName: "Olpe",
    serviceLabel: "Umzugsservice",
    aboutImage: { src: "/team.jpg", alt: "Team" },
  }).map((block) => block.id);
  assert.ok(ids.includes("ai-price"));
  assert.ok(!ids.includes("tpl-price"), "Vorlagen-Kostenblock entfällt");
  assert.ok(ids.includes("tpl-unique"), "Vorlagen-Block ohne Doppelung bleibt");
  assert.ok(ids.includes("tpl-faq"), "FAQ wird nie entfernt");
});

test("replacePlaceholderImages swaps placeholders for real photos with their own alt text", () => {
  const input: CityServiceBlock[] = [
    { ...base, id: "h", type: "hero", title: "T", description: "D", image: "/images/image.png", imageAlt: "Alt", formTitle: "F", formText: "F" },
    { ...base, id: "t", type: "imageText", heading: "X", paragraphs: ["t"], image: "/images/image.png", imageAlt: "Erfundenes Motiv", imagePosition: "left" },
    { ...base, id: "k", type: "imageText", heading: "Y", paragraphs: ["t"], image: "/1.jpg", imageAlt: "Echt", imagePosition: "left" },
    { ...base, id: "g", type: "gallery", heading: "G", columns: 3, aspectRatio: "landscape", images: [{ src: "/images/image.png", alt: "" }, { src: "/5.jpg", alt: "" }] },
  ];
  const output = replacePlaceholderImages(input, images);
  const [hero, text, kept, gallery] = output;
  assert.ok(hero.type === "hero" && hero.image === "/2.jpg" && hero.imageAlt === "Bild /2.jpg");
  assert.ok(text.type === "imageText" && text.image === "/3.jpg" && text.imageAlt === "Bild /3.jpg");
  assert.ok(kept.type === "imageText" && kept.image === "/1.jpg" && kept.imageAlt === "Echt");
  assert.ok(gallery.type === "gallery" && gallery.images.length === 1 && gallery.images[0].src === "/5.jpg");
});

test("generic gallery alt texts get the true photo description, manual ones stay", () => {
  const gallery: CityServiceBlock = {
    ...base,
    id: "g",
    type: "gallery",
    heading: "G",
    columns: 3,
    aspectRatio: "landscape",
    images: [
      { src: "/1.jpg", alt: "Umzugshelden in Olpe – Einblick 1" },
      { src: "/2.jpg", alt: "Treppenhaus beim Umzug" },
      { src: "/9.jpg", alt: "Umzugshelden in Olpe – Einblick 3" },
    ],
  };
  const output = composeCityPageLayout([gallery], { images, cityName: "Olpe", serviceLabel: "Umzug", aboutImage: { src: "/team.jpg", alt: "Team" } });
  const block = output.find((item) => item.id === "g");
  assert.ok(block?.type === "gallery");
  assert.deepEqual(block.images.map((image) => image.alt), ["Bild /1.jpg", "Treppenhaus beim Umzug", "Umzugshelden in Olpe – Einblick 3"]);
});

test("stored alt texts on photos from other towns are replaced by the neutral pool description", () => {
  const regional = [{ src: "/burbach.jpg", alt: "Entrümpelung – Projekt der Umzugshelden aus der Region", regional: true }, ...images];
  const hero: CityServiceBlock = { ...base, id: "hero", type: "hero", title: "T", description: "D", image: "/burbach.jpg", imageAlt: "Team beim Umzug in Olpe", formTitle: "F", formText: "F" };
  const own: CityServiceBlock = { ...base, id: "own", type: "imageText", heading: "X", paragraphs: ["t"], image: "/1.jpg", imageAlt: "Unser Team in Olpe", imagePosition: "left" };
  const output = composeCityPageLayout([hero, own], { images: regional, cityName: "Olpe", serviceLabel: "Umzug", aboutImage: { src: "/team.jpg", alt: "Team" } });
  const byId = new Map(output.map((block) => [block.id, block]));
  const heroOut = byId.get("hero");
  const ownOut = byId.get("own");
  assert.ok(heroOut?.type === "hero" && heroOut.imageAlt === "Entrümpelung – Projekt der Umzugshelden aus der Region");
  assert.ok(ownOut?.type === "imageText" && ownOut.imageAlt === "Unser Team in Olpe");
});

test("alt texts naming another town become neutral, own-town and route alts stay", () => {
  assert.equal(namesOtherTown("Anstricharbeiten in Attendorn", "Altena"), true);
  assert.equal(namesOtherTown("Umzug von Olpe nach Siegen", "Olpe"), false);
  assert.equal(namesOtherTown("Wände streichen in Altena", "Altena"), false);
  assert.equal(namesOtherTown("Frisch gestrichene Wand", "Altena"), false);
  const hero: CityServiceBlock = { ...base, id: "hero", type: "hero", title: "T", description: "D", image: "/attendorn.jpg", imageAlt: "Anstricharbeiten in Attendorn", imageTitle: "Anstricharbeiten in Attendorn", formTitle: "F", formText: "F" };
  const output = composeCityPageLayout([hero], { images, cityName: "Altena", serviceLabel: "Anstricharbeiten", aboutImage: { src: "/team.jpg", alt: "Team" } });
  const heroOut = output.find((block) => block.id === "hero");
  assert.ok(heroOut?.type === "hero");
  assert.equal(heroOut.imageAlt, "Anstricharbeiten – Projekt der Umzugshelden aus der Region");
  assert.equal(heroOut.imageTitle, undefined);
});
