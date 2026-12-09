import type { SeoTermInsight } from "@/types/seo/SeoCenter";

/**
 * Termanalyse nach dem WDF-Prinzip (Within Document Frequency, ähnlich WDF*IDF):
 * Welche Begriffe verwenden die Top-Seiten gemeinsam – und wie stark nutzen wir sie?
 * WDF = log2(Häufigkeit + 1) / log2(Wörter gesamt + 1). Eine IDF über einen
 * Gesamtkorpus fehlt; stattdessen zählt die Abdeckung über die Top-Seiten.
 */

const STOP_WORDS = new Set(
  `aber alle allem allen aller alles also auch auf aus bei beim bereits bis bitte damit dann darauf daher darf darum dass davon dazu dein deine dem den denen denn der deren des dessen dich die dies diese diesem diesen dieser dieses doch dort durch eben ein eine einem einen einer eines einfach einige etwa etwas euch euer eure für gegen genau gerne gibt hab habe haben hat hatte hätte heute hier hin hinter ihm ihn ihnen ihr ihre ihrem ihren ihrer immer indem infos jede jedem jeden jeder jedes jetzt kann kein keine keinen können könnte lassen mehr mein meine mich mit möchten muss müssen nach nein nicht nichts noch nun nur ober oder ohne sehr sein seine seit selbst sich sie sind so solche soll sollte sondern sowie über um und uns unser unsere unter viel viele vom von vor wann war waren warum was weil welche welchen wenn wer werden wie wieder wir wird wo wurde würde zum zur zwar zwischen sowohl bzw ca inkl ggf usw
cookie cookies datenschutz impressum kontakt startseite menü navigation akzeptieren einstellungen weiterlesen mehr erfahren klicken copyright rechte vorbehalten newsletter anmelden login suche agb jahr jahre jahren uhr seite seiten`.split(/\s+/u),
);

const WORD = /[\p{L}][\p{L}-]*[\p{L}]/gu;

function words(text: string) {
  return (text.toLocaleLowerCase("de-DE").match(WORD) ?? []).map((word) => word.replace(/^-+|-+$/gu, ""));
}

/** Wörter mit Groß-/Kleinschreibung: im Deutschen sind Substantive großgeschrieben. */
function casedWords(text: string) {
  return (text.match(WORD) ?? []).map((word) => {
    const clean = word.replace(/^-+|-+$/gu, "");
    const lower = clean.toLocaleLowerCase("de-DE");
    // Komplett großgeschriebene Überschriften zählen nicht als Substantiv-Signal
    const noun = clean !== clean.toLocaleUpperCase("de-DE") && clean[0] !== lower[0];
    return { lower, noun };
  });
}

const qualifies = (word: string, excluded: ReadonlySet<string>) => word.length >= 4 && !STOP_WORDS.has(word) && !excluded.has(word);

/**
 * Häufigkeiten von Begriffen eines Textes: Einzelbegriffe nur als Substantive
 * (Verben/Adjektive wie „bietet“, „schnell“ sind kein Thema), Zweiwort-Begriffe,
 * sobald eines der Wörter ein Substantiv ist („Halteverbotszone beantragen“).
 */
export function termFrequencies(text: string, excluded: ReadonlySet<string> = new Set()) {
  const all = casedWords(text);
  const frequencies = new Map<string, number>();
  const add = (term: string) => frequencies.set(term, (frequencies.get(term) ?? 0) + 1);
  all.forEach((word, index) => {
    if (!qualifies(word.lower, excluded)) return;
    if (word.noun) add(word.lower);
    const next = all[index + 1];
    if (next && qualifies(next.lower, excluded) && (word.noun || next.noun)) add(`${word.lower} ${next.lower}`);
  });
  return { total: all.length, frequencies };
}

const wdf = (frequency: number, total: number) => (total > 0 ? Math.log2(frequency + 1) / Math.log2(total + 1) : 0);
const round = (value: number) => Math.round(value * 1_000) / 1_000;

export function analyzeTerms(input: {
  competitorTexts: string[];
  ownText: string | null;
  /** Marken- und Domainwörter, die nicht als Thema zählen. */
  exclude?: string[];
  limit?: { unigrams: number; bigrams: number };
}): SeoTermInsight[] {
  const excluded = new Set((input.exclude ?? []).flatMap((value) => words(value)));
  const documents = input.competitorTexts.filter((text) => text.trim()).map((text) => termFrequencies(text, excluded));
  // Mit nur einer Quelle wäre jedes Wort „Konsens“ – erst ab zwei Top-Seiten aussagekräftig
  if (documents.length < 2) return [];
  const own = input.ownText ? termFrequencies(input.ownText, excluded) : null;
  const minimumCoverage = documents.length >= 4 ? 3 : 2;
  const limit = input.limit ?? { unigrams: 20, bigrams: 10 };

  const candidates = new Set(documents.flatMap((document) => [...document.frequencies.keys()]));
  const scored = [...candidates].flatMap((term) => {
    const weights = documents.map((document) => wdf(document.frequencies.get(term) ?? 0, document.total));
    const coverage = weights.filter((weight) => weight > 0).length;
    // Zweiwort-Begriffe nur, wenn sie wirklich wiederholt vorkommen
    const repeated = !term.includes(" ") || documents.some((document) => (document.frequencies.get(term) ?? 0) >= 2);
    if (coverage < minimumCoverage || !repeated) return [];
    const competitorWeight = weights.reduce((sum, weight) => sum + weight, 0) / documents.length;
    return [{ term, coverage, competitorWeight, maxWeight: Math.max(...weights), score: coverage * competitorWeight }];
  });

  const pick = (bigram: boolean, count: number) =>
    scored.filter((entry) => entry.term.includes(" ") === bigram).sort((left, right) => right.score - left.score).slice(0, count);

  return [...pick(false, limit.unigrams), ...pick(true, limit.bigrams)]
    .map((entry) => {
      const ownWeight = own ? wdf(own.frequencies.get(entry.term) ?? 0, own.total) : 0;
      const status: SeoTermInsight["status"] =
        ownWeight === 0
          ? "fehlt"
          : ownWeight < entry.competitorWeight * 0.6
            ? "zu wenig"
            : ownWeight > entry.maxWeight * 1.8
              ? "zu viel"
              : "ok";
      return { term: entry.term, coverage: entry.coverage, competitorWeight: round(entry.competitorWeight), ownWeight: round(ownWeight), status };
    })
    .sort((left, right) => right.coverage - left.coverage || right.competitorWeight - left.competitorWeight);
}
