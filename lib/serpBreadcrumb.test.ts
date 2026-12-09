import assert from "node:assert/strict";
import test from "node:test";
import { parseBreadcrumb } from "./serpBreadcrumb";

test("full breadcrumb path is reconstructed", () => {
  assert.deepEqual(parseBreadcrumb("https://www.guenstig-umzugsunternehmen.de › olpe"), {
    domain: "guenstig-umzugsunternehmen.de",
    url: "https://www.guenstig-umzugsunternehmen.de/olpe",
    exact: true,
  });
});

test("elided or labelled breadcrumbs fall back to the origin", () => {
  assert.deepEqual(parseBreadcrumb("https://www.my-hammer.de › ... › Transportunternehmen"), {
    domain: "my-hammer.de",
    url: "https://www.my-hammer.de",
    exact: false,
  });
  assert.equal(parseBreadcrumb("https://olpe.branchen-info.net › Branchenbuch Olpe")?.exact, false);
  assert.equal(parseBreadcrumb("https://www.spedition.org")?.url, "https://www.spedition.org");
});

test("invalid breadcrumbs are rejected", () => {
  assert.equal(parseBreadcrumb(""), null);
  assert.equal(parseBreadcrumb("Startseite › Umzug"), null);
});
