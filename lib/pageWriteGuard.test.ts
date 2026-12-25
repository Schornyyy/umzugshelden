import assert from "node:assert/strict";
import test from "node:test";
import allowlist from "./firestoreWriteAllowlist.json";
import { scanFirestoreWrites } from "./firestoreWriteScan";

/**
 * Seiteninhalte dürfen nur über lib/pageVersions.ts geschrieben werden, damit es zu jeder Änderung
 * eine Version gibt. Die Liste enthält jeden übrigen Schreibaufruf – alle betreffen andere Daten
 * (Aufträge, CRM, Läufe, Einstellungen …). Schlägt der Test fehl: Schreibt der neue Aufruf
 * Seiteninhalte, `writePage`/`writePages` verwenden; sonst den Eintrag bewusst ergänzen.
 */
test("kein Schreibweg für Seiteninhalte umgeht die Versionierung", () => {
  const calls = scanFirestoreWrites(process.cwd()).filter((call) => call.file !== "lib/pageVersions.ts");
  assert.ok(calls.length > 100, "Der Scan findet die bekannten Schreibaufrufe nicht");
  const seen = new Map<string, number>();
  const unexpected: string[] = [];
  for (const call of calls) {
    const key = `${call.receiver}.${call.method}`;
    const id = `${call.file}|${key}`;
    seen.set(id, (seen.get(id) ?? 0) + 1);
    const allowed = (allowlist as Record<string, Record<string, number>>)[call.file]?.[key] ?? 0;
    if (seen.get(id)! > allowed) unexpected.push(`${call.file}:${call.line} ${key}`);
  }
  assert.deepEqual(unexpected, []);
});
