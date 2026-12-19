import assert from "node:assert/strict";
import test from "node:test";
import { articleGraph } from "@/lib/structuredData";
import { buildServiceSchema } from "./ServiceSchema";

function businessOf(graph: Record<string, unknown>[]) {
  const business = graph.find(
    (entry) =>
      ([] as unknown[]).concat(entry["@type"]).includes("MovingCompany"),
  );
  assert.ok(business);
  return business;
}

test("service schema includes local service areas and FAQs", () => {
  const schema = buildServiceSchema({
    name: "Umzugsservice in Olpe",
    description: "Professioneller Umzugsservice.",
    path: "/stadt/olpe/umzugsservice",
    serviceType: "Umzugsservice",
    city: "Olpe",
    region: "Kreis Olpe",
    areaServed: ["Attendorn"],
    breadcrumbs: [
      { name: "Startseite", path: "/" },
      { name: "Umzugsservice in Olpe", path: "/stadt/olpe/umzugsservice" },
    ],
    faqs: [
      {
        question: "Wie läuft der Umzug ab?",
        answer: "Wir planen den Ablauf persönlich.",
      },
    ],
  });

  const graph: Record<string, unknown>[] = schema["@graph"];
  const service = graph.find((entry) => entry["@type"] === "Service");
  assert.ok(service);
  const serviceAreas = service["areaServed"];
  assert.ok(Array.isArray(serviceAreas));
  assert.deepEqual(
    serviceAreas.map((area) => {
      assert.ok(area && typeof area === "object" && "name" in area);
      return area.name;
    }),
    ["Olpe", "Attendorn", "Kreis Olpe"],
  );

  const faq = graph.find((entry) => entry["@type"] === "FAQPage");
  assert.ok(faq);
  const faqEntities = faq["mainEntity"];
  assert.ok(Array.isArray(faqEntities));
  assert.ok(
    faqEntities[0] &&
      typeof faqEntities[0] === "object" &&
      "name" in faqEntities[0],
  );
  assert.equal(faqEntities[0].name, "Wie läuft der Umzug ab?");
  assert.equal(
    graph.filter((entry) => entry["@type"] === "BreadcrumbList").length,
    1,
  );
});

test("business matches the Google profile and carries no self-marked ratings", () => {
  const schema = buildServiceSchema({
    name: "Umzugsservice",
    description: "Umzugsservice.",
    path: "/umzugsservice",
    serviceType: "Umzugsservice",
    faqs: [],
  });
  const graph: Record<string, unknown>[] = schema["@graph"];
  const business = businessOf(graph);

  // Anstricharbeiten ja, aber kein Malerbetrieb – daher nur MovingCompany
  assert.equal(business["@type"], "MovingCompany");
  assert.equal(business["priceRange"], "€€");
  assert.deepEqual(business["sameAs"], [
    "https://maps.google.com/?cid=12177313845833740476",
  ]);
  assert.equal(business["hasMap"], "https://maps.google.com/?cid=12177313845833740476");
  assert.deepEqual(business["openingHoursSpecification"], [
    {
      "@type": "OpeningHoursSpecification",
      dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
      opens: "08:00",
      closes: "18:00",
    },
  ]);
  // Ungenaue Ortsmitte-Koordinaten (weniger als 5 Nachkommastellen) werden nicht ausgegeben
  assert.equal("geo" in business, false);
  const logo = business["logo"];
  assert.ok(logo && typeof logo === "object" && "url" in logo);
  assert.equal(logo.url, "https://www.umzugshelden.io/images/umzugshelden-logo.png");
  assert.equal("aggregateRating" in business, false);
  assert.equal("review" in business, false);
  assert.equal(graph.some((entry) => entry["@type"] === "Review"), false);
  assert.equal(graph.some((entry) => entry["@type"] === "FAQPage"), false);
});

test("article graph names the company as author and only uses images from the article", () => {
  const withImage = articleGraph({
    type: "BlogPosting",
    path: "/blog/umzug/umzug-planen/checkliste",
    headline: "Umzug planen: die Checkliste für einen ruhigen Umzugstag mit allen Fristen",
    description: "Checkliste.",
    image: "/images/image.png",
    datePublished: Date.UTC(2026, 10, 1),
    dateModified: Date.UTC(2026, 11, 1),
    breadcrumbs: [
      { name: "Startseite", path: "/" },
      { name: "Checkliste", path: "/blog/umzug/umzug-planen/checkliste" },
    ],
  });
  const article = withImage.find((node) => node["@type"] === "BlogPosting");
  assert.ok(article);
  assert.deepEqual(article["author"], {
    "@type": "Organization",
    name: "Umzugshelden",
    url: "https://www.umzugshelden.io",
  });
  assert.equal(article["image"], "https://www.umzugshelden.io/images/image.png");
  assert.equal(article["headline"], "Umzug planen: die Checkliste für einen ruhigen Umzugstag mit allen Fristen");
  assert.equal(article["datePublished"], "2026-11-01T00:00:00.000Z");

  const withoutImage = articleGraph({
    type: "Article",
    path: "/projekte/x",
    headline: "Projekt",
    description: "Projekt.",
    datePublished: 0,
    dateModified: Date.UTC(2026, 11, 1),
    breadcrumbs: [
      { name: "Startseite", path: "/" },
      { name: "Projekt", path: "/projekte/x" },
    ],
  });
  const project = withoutImage.find((node) => node["@type"] === "Article");
  assert.ok(project);
  assert.equal("image" in project, false);
});

test("schema texts drop inline markdown that the page renders as formatting", () => {
  const schema = buildServiceSchema({
    name: "Entrümpelung in Radevormwald",
    description: "Entrümpelung",
    path: "/stadt/radevormwald/entruempelung",
    serviceType: "Entrümpelung",
    offers: ["**Besenreine Übergabe** der Räumlichkeit", "[Wertanrechnung](/kontakt) möglich"],
    faqs: [{ question: "Was **kostet** das?", answer: "Siehe [Preise](/preise) und `__Details__`." }],
  });
  const json = JSON.stringify(schema);
  assert.ok(json.includes('"Besenreine Übergabe der Räumlichkeit"'));
  assert.ok(json.includes('"Wertanrechnung möglich"'));
  assert.ok(json.includes('"Was kostet das?"'));
  assert.ok(json.includes('"Siehe Preise und Details."'));
  assert.ok(!/\*\*|\]\(|__|`/u.test(json));
});
