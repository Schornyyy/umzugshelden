import type { SeoScoreDay } from "@/types/seo/SeoCenter";

const DAY_MS = 86_400_000;

const isoDay = (time: number) => new Date(time).toISOString().slice(0, 10);

/** Alle Tage des Zeitraums, auch ohne Daten (sonst hätte die Linie Lücken an falscher Stelle). */
export function eachDay(startDate: string, endDate: string) {
  const days: string[] = [];
  for (let time = Date.parse(startDate); time <= Date.parse(endDate); time += DAY_MS) days.push(isoDay(time));
  return days;
}

/**
 * Plattform-Score je Tag: Ø der jeweils neuesten Analyse jeder Seite bis zu diesem Tag.
 * Wird aus den gespeicherten Analysen berechnet und ist damit auch rückwirkend verfügbar.
 */
export function scoreTimeline(
  audits: Array<{ pageId: string; createdAt: number; score: number }>,
  days: string[],
): SeoScoreDay[] {
  const sorted = [...audits].sort((left, right) => left.createdAt - right.createdAt);
  const latest = new Map<string, number>();
  let cursor = 0;
  return days.map((date) => {
    const endOfDay = Date.parse(date) + DAY_MS;
    while (cursor < sorted.length && sorted[cursor].createdAt < endOfDay) {
      latest.set(sorted[cursor].pageId, sorted[cursor].score);
      cursor += 1;
    }
    const scores = [...latest.values()];
    return {
      date,
      score: scores.length ? Math.round((scores.reduce((sum, score) => sum + score, 0) / scores.length) * 10) / 10 : null,
      audited: scores.length,
    };
  });
}

