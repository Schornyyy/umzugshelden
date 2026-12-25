/**
 * Veränderungen erkennen: gleich lange, vollständige Zeiträume vergleichen und Rauschen ausschließen.
 * Position, Impressionen und Klickrate werden getrennt bewertet.
 */
import { addDays, daysBetween, totalsBetween, type DaySeries, type Totals } from "@/lib/seoGscData";

/** Unter so vielen Impressionen je Zeitraum wird nicht bewertet. */
export const MIN_IMPRESSIONS = 10;
/** Mindestabstand in Plätzen: innerhalb der Top 10 bzw. dahinter. */
export const POSITION_STEP_TOP10 = 2;
export const POSITION_STEP_BEYOND = 5;
/** Impressionen: ab 30 % Unterschied (und mindestens 10). */
export const IMPRESSION_RATIO = 0.3;
export const IMPRESSION_MIN_DELTA = 10;
/** Klickrate: ab 40 % Unterschied, mindestens 3 Klicks und 30 Impressionen. */
export const CTR_RATIO = 0.4;
export const CTR_MIN_CLICKS = 3;
export const CTR_MIN_IMPRESSIONS = 30;
/** Höchstens so lange Zeiträume vor und nach einer Änderung. */
export const SINCE_CHANGE_MAX_DAYS = 28;
const SINCE_CHANGE_MIN_DAYS = 3;

export type Direction = "gestiegen" | "gefallen" | "stabil";
export type Verdict = Direction | "neu" | "verschwunden" | "zu wenig Daten";

export type Window = { from: string; to: string; previousFrom: string; previousTo: string };

export type Comparison = {
  window: Window;
  current: Totals;
  previous: Totals;
  position: Direction | null;
  impressions: Direction | null;
  ctr: Direction | null;
  verdict: Verdict;
};

export function windowOfDays(days: number, end: string): Window {
  return { from: addDays(end, 1 - days), to: end, previousFrom: addDays(end, 1 - 2 * days), previousTo: addDays(end, -days) };
}

/**
 * Gleich lange Zeiträume vor und nach dem Tag, an dem Google die Änderung gelesen hat.
 * null, solange es noch keine 3 vollständigen Tage danach gibt.
 */
export function windowSinceChange(readDate: string, end: string): Window | null {
  const after = Math.min(SINCE_CHANGE_MAX_DAYS, daysBetween(readDate, end));
  if (after < SINCE_CHANGE_MIN_DAYS) return null;
  return { from: addDays(readDate, 1), to: addDays(readDate, after), previousFrom: addDays(readDate, -after), previousTo: addDays(readDate, -1) };
}

export const positionStep = (position: number) => (position <= 10 ? POSITION_STEP_TOP10 : POSITION_STEP_BEYOND);

function positionDirection(previous: Totals, current: Totals): Direction | null {
  if (previous.impressions < MIN_IMPRESSIONS || current.impressions < MIN_IMPRESSIONS || previous.position === null || current.position === null) return null;
  // Der strengere Schwellwert gilt nur, wenn beide Werte hinter den Top 10 liegen
  const step = positionStep(Math.min(previous.position, current.position));
  const delta = current.position - previous.position;
  return delta >= step ? "gefallen" : delta <= -step ? "gestiegen" : "stabil";
}

function impressionDirection(previous: Totals, current: Totals): Direction | null {
  if (previous.impressions < MIN_IMPRESSIONS && current.impressions < MIN_IMPRESSIONS) return null;
  const delta = current.impressions - previous.impressions;
  if (Math.abs(delta) < IMPRESSION_MIN_DELTA || Math.abs(delta) < previous.impressions * IMPRESSION_RATIO) return "stabil";
  return delta > 0 ? "gestiegen" : "gefallen";
}

function ctrDirection(previous: Totals, current: Totals): Direction | null {
  if (previous.impressions < CTR_MIN_IMPRESSIONS || current.impressions < CTR_MIN_IMPRESSIONS) return null;
  const delta = current.ctr - previous.ctr;
  if (Math.abs(current.clicks - previous.clicks) < CTR_MIN_CLICKS || Math.abs(delta) < previous.ctr * CTR_RATIO) return "stabil";
  return delta > 0 ? "gestiegen" : "gefallen";
}

export function compareSeries(series: DaySeries | undefined, window: Window): Comparison {
  const current = totalsBetween(series, window.from, window.to);
  const previous = totalsBetween(series, window.previousFrom, window.previousTo);
  const position = positionDirection(previous, current);
  const impressions = impressionDirection(previous, current);
  const ctr = ctrDirection(previous, current);
  let verdict: Verdict;
  if (!previous.impressions && current.impressions >= MIN_IMPRESSIONS) verdict = "neu";
  else if (!current.impressions && previous.impressions >= MIN_IMPRESSIONS) verdict = "verschwunden";
  else if (position === null && impressions === null) verdict = "zu wenig Daten";
  else verdict = [position, impressions, ctr].find((direction) => direction && direction !== "stabil") ?? "stabil";
  return { window, current, previous, position, impressions, ctr, verdict };
}

export type VerdictBasis = "platz" | "anzeigen" | "klickrate";

/** Welche Kennzahl das Urteil „gestiegen/gefallen“ trägt. */
export function verdictBasis(comparison: Pick<Comparison, "verdict" | "position" | "impressions">): VerdictBasis | null {
  if (comparison.verdict !== "gestiegen" && comparison.verdict !== "gefallen") return null;
  if (comparison.position === comparison.verdict) return "platz";
  return comparison.impressions === comparison.verdict ? "anzeigen" : "klickrate";
}

/** Ist die Veränderung schlecht für die Seite? */
export const isWorse = (comparison: Comparison) => comparison.verdict === "gefallen" || comparison.verdict === "verschwunden";

/**
 * Ab wann liegt die Position schlechter als vorher? Erster Tag im Zeitraum, ab dem die
 * folgenden Tage (gewichtet, 3 Tage) um den Mindestabstand hinter dem Vorzeitraum liegen.
 */
export function dropStart(series: DaySeries | undefined, window: Window): string | null {
  const baseline = totalsBetween(series, window.previousFrom, window.previousTo).position;
  if (baseline === null) return null;
  const threshold = baseline + positionStep(baseline);
  for (let date = window.from; date <= window.to; date = addDays(date, 1)) {
    const day = series?.[date];
    if (!day || day[3] < threshold) continue;
    const smoothed = totalsBetween(series, date, addDays(date, 2)).position;
    if (smoothed !== null && smoothed >= threshold) return date;
  }
  return null;
}
