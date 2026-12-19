/**
 * Kürzen von KI-Texten (Titel, Beschreibungen) ohne hängende Satzreste.
 * Ohne Server-Abhängigkeiten, damit es auch in Tests und im Client nutzbar ist.
 */

/** Kürzt Text auf `maxLength` Zeichen an der letzten Wortgrenze. */
/** Wörter, mit denen ein Titel oder Satz nicht enden kann („… Angebot für“). */
const DANGLING_WORDS = new Set([
  "ab", "alles", "als", "am", "an", "auf", "aus", "bei", "bis", "das", "dem", "den", "der", "des", "die",
  "ein", "eine", "einem", "einen", "einer", "für", "ihr", "ihre", "ihrem", "ihren", "ihrer", "im",
  "in", "inkl.", "jetzt", "mit", "nach", "ohne", "oder", "sowie", "und", "unser", "unsere",
  "unseren", "vom", "von", "wie", "zu", "zum", "zur",
]);
/** Gebeugte Adjektive ohne ihr Nomen („… für professionelle“). Ungebeugte („diskret“) bleiben. */
const DANGLING_ADJECTIVE =
  /^(?:besenrein|diskret|einfühlsam|erfahren|fachgerecht|fair|flexibl|freundlich|günstig|individuell|kompetent|komplett|kostenlos|lokal|persönlich|professionell|pünktlich|regional|sauber|schnell|sicher|sorgfältig|stressfrei|transparent|umweltfreundlich|unverbindlich|zuverlässig)(?:e|en|er|es|em)$/iu;
const TRAILING_SEPARATORS = /[\s,;:–—|·/&+-]+$/u;

/** Entfernt hängende Füllwörter und Trenner am Ende eines gekürzten Textes. */
export function trimDanglingTail(value: string): string {
  let text = value.trim().replace(TRAILING_SEPARATORS, "");
  for (;;) {
    const match = text.match(/(?:^|\s)(\S+)$/u);
    const word = match?.[1] ?? "";
    if (!word || !(DANGLING_WORDS.has(word.toLocaleLowerCase("de")) || DANGLING_ADJECTIVE.test(word))) break;
    const shorter = text.slice(0, text.length - word.length).replace(TRAILING_SEPARATORS, "");
    // Nie bis auf einen Rest kürzen, der nichts mehr aussagt
    if (shorter.length < 15) break;
    text = shorter;
  }
  return text;
}

export function truncateAtWord(value: string, maxLength: number): string {
  const text = value.trim();
  if (text.length <= maxLength) return text;
  const cut = text.slice(0, maxLength + 1);
  // Lieber am Satzende aufhören als mitten in der Handlungsaufforderung
  const sentenceEnd = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  if (sentenceEnd >= maxLength * 0.6) return cut.slice(0, sentenceEnd + 1).trim();
  const boundary = cut.lastIndexOf(" ");
  return trimDanglingTail(boundary > maxLength * 0.6 ? cut.slice(0, boundary) : text.slice(0, maxLength));
}
