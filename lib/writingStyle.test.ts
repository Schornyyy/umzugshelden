import assert from "node:assert/strict";
import test from "node:test";
import { findAiPhrases, HUMAN_WRITING_REVIEW, HUMAN_WRITING_STYLE } from "@/lib/writingStyle";

test("findAiPhrases erkennt typische KI- und Werbefloskeln", () => {
  assert.deepEqual(findAiPhrases("In der heutigen schnelllebigen Zeit bieten wir einen nahtlosen, maßgeschneiderten Service."), [
    "In der heutigen schnelllebigen Zeit",
    "nahtlos",
    "maßgeschneidert",
  ]);
});

test("findAiPhrases lässt sachliche Texte in Ruhe", () => {
  assert.deepEqual(findAiPhrases("Der Preis hängt von Etage, Laufweg und Menge ab. Nach der Besichtigung erhalten Sie ein Angebot."), []);
});

test("Stilregeln nennen die belegte Festpreisgarantie und den Einsatzradius", () => {
  assert.match(HUMAN_WRITING_STYLE, /Festpreisgarantie/u);
  assert.match(HUMAN_WRITING_STYLE, /50 km Umkreis/u);
});

test("Prüfmodus enthält die Stilregeln und den Prüfauftrag", () => {
  assert.ok(HUMAN_WRITING_REVIEW.startsWith(HUMAN_WRITING_STYLE));
  assert.match(HUMAN_WRITING_REVIEW, /PRÜFE/u);
});
