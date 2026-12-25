import assert from "node:assert/strict";
import test from "node:test";
import type { CityServiceBlock } from "@/types/city/CityServicePage";
import { applyBlockOperations, mergeBlockFields } from "./seoBlockRewrite";

const hero: CityServiceBlock = {
  id: "hero",
  type: "hero",
  enabled: true,
  tone: "navy",
  title: "Umzug Olpe",
  description: "Alt",
  image: "/images/hero.jpg",
  imageAlt: "Team",
  formTitle: "Anfrage",
  formText: "Text",
};
const cards: CityServiceBlock = {
  id: "cards",
  type: "cardGrid",
  enabled: true,
  tone: "white",
  heading: "Leistungen",
  cards: [
    { title: "A", text: "Alt A" },
    { title: "B", text: "Alt B" },
  ],
  columns: 2,
  numbered: false,
};
const intro: CityServiceBlock = { id: "intro", type: "intro", enabled: true, tone: "white", heading: "Dünn", text: "Kurz" };
const contact: CityServiceBlock = { id: "contact", type: "contact", enabled: true, tone: "accent", heading: "Kontakt", text: "x", showPhone: true, showEmail: true, showForm: true };

test("only text fields with the original shape are merged", () => {
  const { block, changed } = mergeBlockFields(hero, { title: "Umzugsunternehmen Olpe", image: "https://evil.example/x.jpg", tone: "white", unknown: "x" });
  assert.equal(changed, true);
  assert.equal((block as typeof hero & { type: "hero" }).title, "Umzugsunternehmen Olpe");
  assert.equal((block as { image: string }).image, "/images/hero.jpg");
  assert.equal(block.tone, "navy");
  assert.equal("unknown" in block, false);
});

test("card lists keep their element shape and reject incomplete items", () => {
  const { block } = mergeBlockFields(cards, { cards: [{ title: "Neu A", text: "Neuer Text A" }, { title: "Neu B", text: "Neuer Text B" }, { title: "ohne Text" }] });
  assert.deepEqual((block as { cards: unknown[] }).cards, [
    { title: "Neu A", text: "Neuer Text A" },
    { title: "Neu B", text: "Neuer Text B" },
  ]);
});

test("invented facts are scrubbed and contact blocks stay untouched", () => {
  const { block } = mergeBlockFields(intro, {
    text: "Wir helfen beim Umzug in Olpe. Unsere Öffnungszeiten sind Montag bis Freitag von 8:00 bis 18:00 Uhr. Schreiben Sie an info@example.de. Seit 25 Jahren erfahren.",
  });
  assert.equal((block as { text: string }).text, "Wir helfen beim Umzug in Olpe.");
  assert.equal(mergeBlockFields(contact, { text: "Neu" }).changed, false);
});

test("the fixed-price guarantee survives while other guarantees are scrubbed", () => {
  const { block } = mergeBlockFields(intro, {
    text: "Sie erhalten ein Angebot mit Festpreisgarantie. Wir garantieren absolute Diskretion. Die Festpreis-Garantie gilt ab 500 €.",
  });
  assert.equal((block as { text: string }).text, "Sie erhalten ein Angebot mit Festpreisgarantie.");
});

test("removals are limited to content blocks and additions land before contact", () => {
  const result = applyBlockOperations(
    [hero, intro, cards, contact],
    {
      updates: [],
      removals: [
        { blockId: "intro", reason: "zu dünn" },
        { blockId: "contact", reason: "nie entfernen" },
      ],
      additions: [{ afterBlockId: null, section: "Halteverbot", reason: "Thema fehlt" }],
    },
    (section, index) => [{ id: `new-${index}`, type: "intro", enabled: true, tone: "white", heading: section, text: "Neu" }],
  );
  assert.deepEqual(result.blocks.map((block) => block.id), ["hero", "cards", "new-0", "contact"]);
  assert.deepEqual(result.changes.map((change) => change.op), ["remove", "add"]);
});
