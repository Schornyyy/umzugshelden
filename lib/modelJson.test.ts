import assert from "node:assert/strict";
import test from "node:test";
import { jsonErrorExcerpt, parseModelJson } from "@/lib/modelJson";

test("parseModelJson repariert überzählige Kommas und Code-Blöcke", () => {
  assert.deepEqual(parseModelJson('{"a":[1,2,],\n  "b":{"c":"x, y",\n  },\n}'), { a: [1, 2], b: { c: "x, y" } });
  assert.deepEqual(parseModelJson('```json\n{"a":1}\n```'), { a: 1 });
  assert.throws(() => parseModelJson('{"a":'), SyntaxError);
});

test("parseModelJson ergänzt fehlende Anführungszeichen vor Feldnamen", () => {
  const broken = '{\n  "plan": [\n    {\n      "target": "Einleitung: Bezug zu Olpe",\n      reason": "fehlt"\n    },\n    {\n      "target": "x",\n      :reason": "auch"\n    }\n  ]\n}';
  assert.deepEqual(parseModelJson(broken), { plan: [{ target: "Einleitung: Bezug zu Olpe", reason: "fehlt" }, { target: "x", reason: "auch" }] });
});

test("jsonErrorExcerpt zeigt die Umgebung der Fehlerstelle", () => {
  const content = `${"x".repeat(300)}FEHLER${"y".repeat(300)}`;
  assert.match(jsonErrorExcerpt(content, new SyntaxError("Unexpected token at position 300"), 10), /FEHLER/u);
});
