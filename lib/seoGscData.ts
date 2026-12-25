/**
 * Rechnen mit dem GSC-Archiv (ohne Server-Abhängigkeiten): Tageswerte zusammenführen,
 * Tage ersetzen und Zeiträume summieren. Position immer nach Impressionen gewichtet.
 */

/** [Klicks, Impressionen, Klickrate, Position] eines Tages. */
export type DayValue = [number, number, number, number];
export type DaySeries = Record<string, DayValue>;

export type Totals = { clicks: number; impressions: number; ctr: number; position: number | null };

export const PROVISIONAL_DAYS = 4;
const DAY_MS = 86_400_000;

export const isoDay = (time: number) => new Date(time).toISOString().slice(0, 10);
export const addDays = (date: string, days: number) => isoDay(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS);
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);

/** Erster Tag, dessen Zahlen noch „vorläufig“ sind. */
export const firstProvisionalDay = (now = Date.now()) => isoDay(now - PROVISIONAL_DAYS * DAY_MS);
/** Letzter vollständiger Tag. */
export const lastFullDay = (now = Date.now()) => addDays(firstProvisionalDay(now), -1);
export const isProvisional = (date: string, now = Date.now()) => date >= firstProvisionalDay(now);

export function makeDay(clicks: number, impressions: number, position: number): DayValue {
  return [clicks, impressions, impressions ? Math.round((clicks / impressions) * 10_000) / 10_000 : 0, Math.round(position * 100) / 100];
}

/** Zwei Werte desselben Tages (z. B. alte und neue URL) zusammenführen. */
export function mergeDay(left: DayValue | undefined, right: DayValue): DayValue {
  if (!left) return right;
  const impressions = left[1] + right[1];
  const position = impressions ? (left[3] * left[1] + right[3] * right[1]) / impressions : right[3];
  return makeDay(left[0] + right[0], impressions, position);
}

export function totalsBetween(series: DaySeries | undefined, from: string, to: string): Totals {
  let clicks = 0;
  let impressions = 0;
  let weighted = 0;
  for (const [date, [dayClicks, dayImpressions, , position]] of Object.entries(series ?? {})) {
    if (date < from || date > to) continue;
    clicks += dayClicks;
    impressions += dayImpressions;
    weighted += position * dayImpressions;
  }
  return { clicks, impressions, ctr: impressions ? clicks / impressions : 0, position: impressions ? Math.round((weighted / impressions) * 10) / 10 : null };
}

/** Tage des Zeitraums durch die neu geholten ersetzen (Tage ohne Daten fallen weg). */
export function replaceDays(existing: DaySeries, fresh: DaySeries, from: string, to: string): DaySeries {
  const kept = Object.entries(existing).filter(([date]) => date < from || date > to);
  return Object.fromEntries([...kept, ...Object.entries(fresh)].sort(([left], [right]) => (left < right ? -1 : 1)));
}

export const monthOf = (date: string) => date.slice(0, 7);

export function monthsBetween(from: string, to: string) {
  const months: string[] = [];
  for (let month = monthOf(from); month <= monthOf(to); ) {
    months.push(month);
    const [year, number] = month.split("-").map(Number);
    month = number === 12 ? `${year + 1}-01` : `${year}-${String(number + 1).padStart(2, "0")}`;
  }
  return months;
}

/** Erster und letzter Tag eines Monats, auf den Zeitraum begrenzt. */
export function monthRange(month: string, from: string, to: string) {
  const first = `${month}-01`;
  const [year, number] = month.split("-").map(Number);
  const last = isoDay(Date.UTC(year, number, 0));
  return { from: first < from ? from : first, to: last > to ? to : last };
}

/** Montag der Kalenderwoche (ISO 8601). */
export const mondayOf = (date: string) => addDays(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7));

/** Kalenderwoche nach ISO 8601 (die Woche gehört zum Jahr ihres Donnerstags). */
export function isoWeek(date: string) {
  const thursday = addDays(mondayOf(date), 3);
  const year = Number(thursday.slice(0, 4));
  return { year, week: 1 + Math.floor(daysBetween(`${year}-01-01`, thursday) / 7) };
}

/** Kalendertag in Deutschland zu einem Zeitpunkt. */
export const berlinDay = (time: number) => new Date(time).toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
