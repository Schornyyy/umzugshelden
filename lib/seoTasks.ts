/**
 * „Was jetzt?“: genau eine nächste Aufgabe je Money Page, sortiert nach Wirkung
 * (Suchvolumen × Kaufabsicht × möglicher Klickgewinn).
 */
import { germanDate, type CauseResult } from "@/lib/seoCauses";
import { daysBetween } from "@/lib/seoGscData";
import { keywordIntent } from "@/lib/seoIntent";
import { clickGain } from "@/lib/seoOpportunities";

export type TaskKind =
  | "indexierung"
  | "warten"
  | "zuruecksetzen"
  | "titel"
  | "vergleichen"
  | "links"
  | "kannibalisierung"
  | "bewertungen"
  | "nichts";

export type PageTask = {
  kind: TaskKind;
  title: string;
  reason: string;
  /** Geschätzte Mehr-Klicks pro Monat, gewichtet – Grundlage der Reihenfolge. */
  impact: number;
  versionId?: string;
  url?: string;
  other?: string;
};

export type TaskInput = {
  url: string;
  keyword: string;
  causes: CauseResult;
  /** Durchschnittlicher Platz (GSC, 28 Tage). */
  position: number | null;
  impressions: number;
  ctr: number;
  /** Suchvolumen pro Monat (DataForSEO), null = unbekannt. */
  volume: number | null;
  /** Kartenblock auf der Ergebnisseite. */
  mapPack: boolean;
  today: string;
};

export const TASK_TITLES: Record<TaskKind, string> = {
  indexierung: "Bei Google anmelden",
  warten: "Abwarten",
  zuruecksetzen: "Änderung zurücksetzen",
  titel: "Titel und Beschreibung verbessern",
  vergleichen: "Mit den Top 5 vergleichen",
  links: "Interne Links ergänzen",
  kannibalisierung: "Doppelte Seiten entzerren",
  bewertungen: "Bewertungen und Google-Maps-Profil stärken",
  nichts: "Nichts tun",
};

/** So lange warten wir auf Google, bevor die Seite neu angemeldet werden sollte. */
export const WAIT_DAYS = 14;
/** War Google länger nicht auf der Seite, kommt es auch für die Änderung so bald nicht – gleich anmelden. */
export const STALE_VISIT_DAYS = 30;
const INTENT_WEIGHT = { money: 1, brand: 0.5, info: 0.3 } as const;

const number = (value: number) => value.toLocaleString("de-DE", { maximumFractionDigits: 1 });

export function taskImpact(keyword: string, volume: number | null, impressions: number, position: number | null) {
  const demand = Math.max(volume ?? 0, impressions);
  return Math.round(clickGain(demand, position) * INTENT_WEIGHT[keywordIntent(keyword)] * 10) / 10;
}

export function nextTask(input: TaskInput): PageTask {
  const impact = taskImpact(input.keyword, input.volume, input.impressions, input.position);
  const task = (kind: TaskKind, reason: string, extra: Partial<PageTask> = {}): PageTask => ({
    kind,
    title: TASK_TITLES[kind],
    reason,
    impact: kind === "nichts" || kind === "warten" ? 0 : impact,
    ...extra,
  });
  const { causes } = input;
  const cause = (kind: string) => causes.causes.find((entry) => entry.kind === kind);

  const index = cause("index");
  if (index?.confidence === "sicher") return task("indexierung", index.text, { url: input.url });
  const open = cause("offen");
  if (open) {
    const since = open.date ?? input.today;
    if (daysBetween(since, input.today) > WAIT_DAYS) return task("indexierung", `${open.text} Bitte die Indexierung neu beantragen.`, { url: input.url });
    if (!open.lastSeen) return task("indexierung", `${open.text} Google hat die Seite noch nie besucht – bitte die Indexierung beantragen.`, { url: input.url });
    if (daysBetween(open.lastSeen, input.today) > STALE_VISIT_DAYS) {
      return task("indexierung", `${open.text} Google war zuletzt am ${germanDate(open.lastSeen)} auf der Seite und kommt von selbst so bald nicht wieder – bitte die Indexierung beantragen.`, { url: input.url });
    }
    return task("warten", `Google hat die Änderung vom ${germanDate(since)} noch nicht gelesen – bis dahin ist keine Bewertung möglich.`);
  }
  const own = cause("eigene-aenderung");
  if (own && /fiel der Platz/u.test(own.evidence)) return task("zuruecksetzen", own.text, { versionId: own.versionId });
  const cannibal = cause("kannibalisierung");
  if (cannibal) return task("kannibalisierung", cannibal.text, { other: cannibal.other });
  const competitor = cause("konkurrenz");
  if (competitor) return task("vergleichen", competitor.text);
  const snippet = cause("snippet") ?? cause("kartenblock");
  if (snippet) return snippet.kind === "kartenblock" ? task("bewertungen", snippet.text) : task("titel", `${snippet.text} ${snippet.evidence}`);
  if (cause("nachfrage")) return task("nichts", "Es wird gerade weniger gesucht – die Seite selbst hält ihren Platz.");
  if (causes.status === "unklar") return task("vergleichen", "Der Platz ist gefallen, die Ursache ist unklar – zuerst mit den Top 5 vergleichen.");

  const { position, impressions, ctr } = input;
  if (position === null) {
    return (input.volume ?? 0) >= 10
      ? task("links", `${input.volume} Suchen pro Monat, Google zeigt die Seite noch nicht – interne Links helfen beim Finden.`)
      : task("nichts", "Kaum Nachfrage und noch keine Daten.");
  }
  if (position > 20) return task("links", `Platz ${number(position)}: Die Seite braucht mehr Gewicht durch interne Links.`);
  if (position > 3.5) return task("vergleichen", `Platz ${number(position)}: knapp vor den Top 3 – Inhalt mit den Top 5 vergleichen.`);
  if (impressions >= 30 && ctr < 0.05) return task("titel", `Platz ${number(position)}, aber nur ${number(ctr * 100)} % klicken.`);
  if (input.mapPack) return task("bewertungen", `Platz ${number(position)} – darüber steht der Kartenblock, dort zählen Bewertungen.`);
  return task("nichts", `Platz ${number(position)} – alles in Ordnung.`);
}

export type TaskState = { kind: TaskKind; status: "erledigt" | "später"; at: number; until: number };

/** Erledigt: 28 Tage Ruhe (dann zeigen neue Zahlen, ob es half); später: 7 Tage. */
export const TASK_SNOOZE_DAYS = { erledigt: 28, später: 7 } as const;
export const TODAY_LIMIT = 5;

/** Offene Aufgaben nach Wirkung, ohne erledigte und verschobene; `limit` = „Heute wichtig“. */
export function todayTasks<T extends { pageId: string; task: PageTask }>(rows: T[], states: Record<string, TaskState>, now: number, limit = TODAY_LIMIT): T[] {
  return rows
    .filter((row) => {
      if (row.task.kind === "nichts" || row.task.kind === "warten") return false;
      const state = states[row.pageId];
      return !state || state.kind !== row.task.kind || state.until <= now;
    })
    .sort((left, right) => right.task.impact - left.task.impact || left.pageId.localeCompare(right.pageId))
    .slice(0, limit);
}
