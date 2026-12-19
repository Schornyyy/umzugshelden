import assert from "node:assert/strict";
import test from "node:test";
import { CITY_SERVICE_CONTENT_LAST_MODIFIED } from "./cityServiceSeo";
import { getResolvedPageModifiedDate } from "./cityServiceStructuredData";

test("modified date follows real page and template edits", () => {
  const edited = Date.UTC(2026, 11, 16, 10, 13, 20);
  const templateEdit = Date.UTC(2026, 11, 18);
  assert.equal(
    getResolvedPageModifiedDate({
      page: { updatedAt: edited, inheritTemplate: false, blocks: [{}] },
      template: { updatedAt: templateEdit },
    }),
    new Date(edited).toISOString(),
  );
  assert.equal(
    getResolvedPageModifiedDate({
      page: { updatedAt: edited, inheritTemplate: true },
      template: { updatedAt: templateEdit },
    }),
    new Date(templateEdit).toISOString(),
  );
  assert.equal(
    getResolvedPageModifiedDate({
      page: { updatedAt: 0, inheritTemplate: true },
      template: { updatedAt: 0 },
    }),
    CITY_SERVICE_CONTENT_LAST_MODIFIED,
  );
});
