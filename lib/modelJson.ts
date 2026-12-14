/**
 * JSON aus einer KI-Antwort lesen. Gemini liefert trotz JSON-Modus gelegentlich
 * überzählige Kommas vor } oder ] oder umschließende ```json-Blöcke – beides wird repariert.
 * Wirft den ursprünglichen Fehler, wenn auch die reparierte Fassung ungültig ist.
 */
export function parseModelJson(content: string): unknown {
  try {
    return JSON.parse(content);
  } catch (error) {
    const repaired = content
      .trim()
      .replace(/^```(?:json)?\s*/u, "")
      .replace(/\s*```$/u, "")
      // Komma direkt vor schließender Klammer (außerhalb von Strings unkritisch, in Texten praktisch nie so)
      .replace(/,(\s*[}\]])/gu, "$1")
      // Feldname ohne öffnendes Anführungszeichen („reason": …“ oder „:reason": …“). Ein Feldname steht im
      // eingerückten JSON immer am Zeilenanfang, Strings enthalten keine Zeilenumbrüche – Texte bleiben unberührt.
      .replace(/^(\s*)[^"\s\w{}[\]]?([A-Za-z_][A-Za-z0-9_]*)"(\s*:)/gmu, '$1"$2"$3');
    try {
      return JSON.parse(repaired);
    } catch {
      throw error;
    }
  }
}

/** Ausschnitt um die Fehlerstelle für das Log („… at position 2676 …“). */
export function jsonErrorExcerpt(content: string, error: unknown, radius = 120) {
  const position = Number(/position (\d+)/u.exec(error instanceof Error ? error.message : "")?.[1]);
  if (!Number.isFinite(position)) return content.slice(-radius * 2);
  return content.slice(Math.max(0, position - radius), position + radius);
}
