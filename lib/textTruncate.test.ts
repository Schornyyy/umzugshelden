import assert from "node:assert/strict";
import test from "node:test";
import { trimDanglingTail, truncateAtWord } from "./textTruncate";

test("truncated titles never end on a dangling word or adjective", () => {
  assert.equal(truncateAtWord("Entrümpelung Balve: Kostenloses Angebot für Ihre Räumung im Sauerland", 45), "Entrümpelung Balve: Kostenloses Angebot");
  assert.equal(truncateAtWord("Entrümpelung Ennepetal: Ihr Experte für professionelle Räumungen", 54), "Entrümpelung Ennepetal: Ihr Experte");
  assert.equal(truncateAtWord("Wände streichen lassen Hemer | Professionelle Malerarbeiten", 45), "Wände streichen lassen Hemer");
  assert.equal(truncateAtWord("Entrümpelung Drolshagen: Diskret, professionell & zum Festpreis", 55), "Entrümpelung Drolshagen: Diskret, professionell");
  assert.equal(truncateAtWord("Kurzer Titel", 60), "Kurzer Titel");
});

test("descriptions are cut at the last full sentence", () => {
  const text = "Professionelle Entrümpelung in Altenkirchen. Wir räumen besenrein und diskret. Jetzt kostenloses Angebot anfordern!";
  assert.equal(truncateAtWord(text, 100), "Professionelle Entrümpelung in Altenkirchen. Wir räumen besenrein und diskret.");
});

test("trimDanglingTail leaves complete titles alone and repairs cut ones", () => {
  assert.equal(trimDanglingTail("Seniorenumzug Eslohe: Stressfrei & Persönlich mit"), "Seniorenumzug Eslohe: Stressfrei & Persönlich");
  assert.equal(trimDanglingTail("Umzug & Entrümpelung Hachenburg – Ihr Helfer für Umzug &"), "Umzug & Entrümpelung Hachenburg – Ihr Helfer für Umzug");
  assert.equal(trimDanglingTail("Umzugsunternehmen Olpe – Umzug zum Festpreis | Umzugshelden"), "Umzugsunternehmen Olpe – Umzug zum Festpreis | Umzugshelden");
  assert.equal(trimDanglingTail("Ihr Umzug in Olpe. Jetzt anfragen!"), "Ihr Umzug in Olpe. Jetzt anfragen!");
});
