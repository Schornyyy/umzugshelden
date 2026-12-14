import assert from "node:assert/strict";
import test from "node:test";
import { isLocalQuery, isMoneyPage, keywordIntent } from "@/lib/seoIntent";

test("keywordIntent erkennt Kaufabsicht", () => {
  for (const query of ["entrümpelung olpe", "umzug olpe", "umzugsfirma attendorn", "umzugsunternehmen siegen", "haushaltsauflösung drolshagen", "maler olpe", "umzug kosten olpe", "möbel aufbauen lassen", "entrümpelung in der nähe", "seniorenumzug remscheid"]) {
    assert.equal(keywordIntent(query), "money", query);
  }
});

test("keywordIntent erkennt Informationssuchen", () => {
  for (const query of ["sperrmüll siegen", "stadt drolshagen sperrmüll anmelden", "wertstoffhof lennestadt preise", "umzug checkliste", "wertstoffhof olpe öffnungszeiten", "sperrmüll termine 2026", "sperrmüll siegen kostenlos", "sperrmüll in der nähe", "wie viel kostet ein umzug selber machen"]) {
    assert.equal(keywordIntent(query), "info", query);
  }
  assert.equal(keywordIntent("umzugshelden"), "brand");
});

test("isMoneyPage unterscheidet Leistungs- und Ratgeberseiten", () => {
  assert.ok(isMoneyPage({ pageType: "stadt-service", path: "/stadt/olpe/entruempelung" }));
  assert.ok(isMoneyPage({ pageType: "static", path: "/umzugsservice" }));
  assert.ok(!isMoneyPage({ pageType: "blog", path: "/blog/x" }));
  assert.ok(!isMoneyPage({ pageType: "static", path: "/impressum" }));
});

test("isLocalQuery erkennt Orte aus dem Einsatzgebiet", () => {
  assert.ok(isLocalQuery("entrümpelung olpe"));
  assert.ok(isLocalQuery("umzugsunternehmen in der nähe"));
  assert.ok(isLocalQuery("seniorenumzug bad laasphe"));
  assert.ok(!isLocalQuery("entrümpelung kleve"));
  assert.ok(!isLocalQuery("entrümpelung wertanrechnung"));
});
