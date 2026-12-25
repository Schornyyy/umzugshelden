/**
 * „Warum“: regelbasierte Ursachen zu einer Veränderung. Jede Ursache braucht einen Beleg
 * (Datum, Zahl, Quelle); ohne Beleg steht „Ursache unklar“. Keine KI-Vermutungen.
 */
import { isWorse, type Comparison } from "@/lib/seoChange";
import { daysBetween } from "@/lib/seoGscData";

export type CauseKind =
  | "index"
  | "offen"
  | "eigene-aenderung"
  | "nachfrage"
  | "konkurrenz"
  | "kannibalisierung"
  | "google-update"
  | "kartenblock"
  | "snippet";

export type Confidence = "sicher" | "wahrscheinlich" | "möglich";

export type Cause = {
  kind: CauseKind;
  confidence: Confidence;
  text: string;
  evidence: string;
  source: string;
  date?: string;
  versionId?: string;
  /** Andere eigene Seite (Kannibalisierung) oder fremde Domain (Konkurrenz). */
  other?: string;
  /** Letzter Besuch von Google (bei „offen“); fehlt, wenn Google die Seite nie besucht hat. */
  lastSeen?: string;
};

export type OwnChange = { date: string; versionId?: string; summary: string; trigger: string };

export type CauseInput = {
  /** Vergleich der Seite (z. B. 28 Tage). */
  comparison: Comparison;
  /** Erster Tag, ab dem die Position schlechter ist. */
  dropStart: string | null;
  /** Eigene Änderungen an der Seite, beliebige Reihenfolge. */
  changes: OwnChange[];
  /** null = Index nicht geprüft. */
  index: { indexed: boolean; coverage: string; checkedAt: string; canonicalOther: string | null } | null;
  /** Tage, an denen Google die Seite laut URL-Prüfung gelesen hat. */
  crawls: string[];
  /** Impressionen der ganzen Website im selben Vergleich (aktuell / vorher). */
  site: { current: number; previous: number };
  /** Suchvolumen letzter Monat gegenüber dem davor (null = unbekannt). */
  demandRatio: number | null;
  /** Neue bzw. aufgestiegene Domains, die in den Top 5 vor uns stehen. */
  competitors: Array<{ domain: string; rank: number; date: string; isNew: boolean; portal: boolean }>;
  /** Kartenblock oder KI-Übersicht neu erschienen. */
  serpFeatures: Array<{ feature: string; date: string }>;
  googleUpdates: Array<{ title: string; from: string; to: string }>;
  /** Andere eigene URL, die eine Suchanfrage dieser Seite übernommen hat. */
  cannibal: Array<{ query: string; path: string; impressions: number; ownBefore: number; ownNow: number }>;
};

export type CauseResult = {
  /** ok = bewertet, offen = Google hat die Änderung noch nicht gelesen, unklar = Veränderung ohne Beleg. */
  status: "ok" | "offen" | "unklar";
  note: string;
  causes: Cause[];
};

/** Ab so viel Rückgang der Website gilt ein Seitenrückgang als Nachfrage/Saison. */
export const SITE_DEMAND_DROP = 0.25;
export const VOLUME_DROP = 0.25;
const MAX_CAUSES = 3;
/** Ein Positionsverlust kann der Änderung nur so lange nach dem Lesen zugeschrieben werden. */
const EFFECT_DAYS = 21;

const WEIGHT: Record<Confidence, number> = { sicher: 0, wahrscheinlich: 1, möglich: 2 };
export const germanDate = (date: string) => date.split("-").reverse().join(".");
const percent = (before: number, after: number) => (before ? Math.round(((after - before) / before) * 100) : 0);
const number = (value: number | null) => (value === null ? "–" : value.toLocaleString("de-DE", { maximumFractionDigits: 1 }));

/** Erster Besuch von Google ab der Änderung (null = noch nicht gelesen). */
export function readAfter(changeDate: string, crawls: string[]) {
  return crawls.filter((date) => date >= changeDate).sort()[0] ?? null;
}

export function findCauses(input: CauseInput): CauseResult {
  const { comparison, index } = input;
  const { window, previous, current } = comparison;

  // Index-Problem geht vor allem anderen
  if (index && !index.indexed) {
    return {
      status: "ok",
      note: "Die Seite steht nicht im Google-Index.",
      causes: [{ kind: "index", confidence: "sicher", text: "Die Seite ist nicht im Google-Index – sie kann nicht gefunden werden.", evidence: `URL-Prüfung vom ${germanDate(index.checkedAt)}: „${index.coverage}“`, source: "Google-Index", date: index.checkedAt }],
    };
  }

  const changes = [...input.changes].sort((left, right) => (left.date < right.date ? 1 : -1));
  const latest = changes[0];
  // Nicht gelesen = Wirkung offen: keine Bewertung (nur wenn die Indexprüfung Lesezeitpunkte liefert)
  if (latest && index && !readAfter(latest.date, input.crawls) && daysBetween(latest.date, window.to) <= 60) {
    const lastSeen = [...input.crawls].sort().at(-1);
    return {
      status: "offen",
      note: "Wirkung noch offen: Google hat die neue Fassung noch nicht gelesen.",
      causes: [{ kind: "offen", confidence: "sicher", text: `Die Änderung vom ${germanDate(latest.date)} hat Google noch nicht gelesen.`, evidence: lastSeen ? `Letzter Besuch von Google: ${germanDate(lastSeen)}` : "Google hat die Seite noch nicht besucht.", source: "Google-Index", date: latest.date, versionId: latest.versionId, ...(lastSeen ? { lastSeen } : {}) }],
    };
  }

  const causes: Cause[] = [];
  const worse = isWorse(comparison);
  const changed = comparison.verdict !== "stabil" && comparison.verdict !== "zu wenig Daten";
  if (!changed) return { status: "ok", note: comparison.verdict === "stabil" ? "Keine nennenswerte Veränderung." : "Zu wenig Daten für eine Bewertung.", causes };

  const positionFell = comparison.position === "gefallen" || comparison.verdict === "verschwunden";
  const positionMoved = positionFell || comparison.position === "gestiegen";
  const positionText = `Platz ${number(previous.position)} → ${number(current.position)}`;

  // Eigene Änderung: gelesen, und die Bewegung beginnt erst danach
  for (const change of changes) {
    const read = readAfter(change.date, input.crawls);
    if (!read || !positionMoved || read > window.to || read < window.previousFrom) continue;
    const start = input.dropStart;
    const fits = positionFell ? start !== null && start >= read && daysBetween(read, start) <= EFFECT_DAYS : read >= window.previousTo;
    if (!fits) continue;
    causes.push({
      kind: "eigene-aenderung",
      confidence: "wahrscheinlich",
      text: `Wahrscheinlich die eigene Änderung vom ${germanDate(change.date)}.`,
      evidence: `${change.summary}. Google hat sie am ${germanDate(read)} gelesen${start && positionFell ? `, ab dem ${germanDate(start)} fiel der Platz` : ""} (${positionText}).`,
      source: "Versionsverlauf, Google-Index, Search Console",
      date: change.date,
      versionId: change.versionId,
    });
    break;
  }

  // Nachfrage/Saison: weniger gezeigt bei gleichem Platz, und auch sonst weniger Suchen
  if (comparison.impressions === "gefallen" && !positionFell) {
    const siteChange = percent(input.site.previous, input.site.current);
    const volumeDown = input.demandRatio !== null && input.demandRatio <= 1 - VOLUME_DROP;
    if (siteChange <= -SITE_DEMAND_DROP * 100 || volumeDown) {
      causes.push({
        kind: "nachfrage",
        confidence: "wahrscheinlich",
        text: "Es wird gerade weniger gesucht (Nachfrage/Saison).",
        evidence: `Wie oft gezeigt: ${previous.impressions} → ${current.impressions} (${percent(previous.impressions, current.impressions)} %), ganze Website ${siteChange} %${volumeDown ? `, Suchvolumen ${Math.round((input.demandRatio! - 1) * 100)} %` : ""}; Platz unverändert.`,
        source: volumeDown ? "Search Console, DataForSEO" : "Search Console",
      });
    }
  }

  const inPeriod = (date: string) => date >= window.previousFrom;

  for (const competitor of input.competitors.filter((entry) => inPeriod(entry.date)).slice(0, 2)) {
    if (!worse) break;
    causes.push({
      kind: "konkurrenz",
      confidence: positionFell ? "wahrscheinlich" : "möglich",
      text: `${competitor.portal ? "Ein Portal" : "Ein Wettbewerber"} steht jetzt in den Top 5 vor uns: ${competitor.domain}.`,
      evidence: `${competitor.isNew ? "Neu" : "Aufgestiegen"} auf Platz ${competitor.rank} (Top-5-Abfrage vom ${germanDate(competitor.date)}).`,
      source: "DataForSEO (SERP-Test)",
      date: competitor.date,
      other: competitor.domain,
    });
  }

  for (const takeover of input.cannibal.slice(0, 1)) {
    if (!worse && !positionFell) break;
    causes.push({
      kind: "kannibalisierung",
      confidence: "wahrscheinlich",
      text: `Eine andere eigene Seite hat die Suche „${takeover.query}“ übernommen: ${takeover.path}.`,
      evidence: `${takeover.path} wurde ${takeover.impressions}× gezeigt; diese Seite ${takeover.ownBefore}× → ${takeover.ownNow}×.`,
      source: "Search Console",
      other: takeover.path,
    });
  }

  if (index?.canonicalOther && worse) {
    causes.push({ kind: "index", confidence: "wahrscheinlich", text: `Google wertet eine andere Adresse als Hauptseite: ${index.canonicalOther}.`, evidence: `URL-Prüfung vom ${germanDate(index.checkedAt)}.`, source: "Google-Index", date: index.checkedAt, other: index.canonicalOther });
  }

  const movedOn = input.dropStart ?? window.from;
  const update = input.googleUpdates.find((entry) => (positionFell ? movedOn >= entry.from && movedOn <= entry.to : entry.from <= window.to && entry.to >= window.from));
  if (update && positionMoved) {
    causes.push({ kind: "google-update", confidence: "möglich", text: `Möglich: Google-Update („${update.title}“).`, evidence: `Update vom ${germanDate(update.from)} bis ${germanDate(update.to)}; Veränderung ab ${germanDate(movedOn)}.`, source: "Google Search Status", date: update.from });
  }

  // Platz gleich, aber weniger Klicks je Anzeige: Darstellung bei Google
  if (comparison.ctr === "gefallen" && !positionFell) {
    const feature = input.serpFeatures.find((entry) => inPeriod(entry.date));
    const ctrText = `Klickrate ${number(previous.ctr * 100)} % → ${number(current.ctr * 100)} % bei ${positionText}.`;
    causes.push(
      feature
        ? { kind: "kartenblock", confidence: "wahrscheinlich", text: `Bei Google ist ein neuer Block erschienen (${feature.feature}), der Klicks abzieht.`, evidence: `${ctrText} Erschienen: ${germanDate(feature.date)}.`, source: "DataForSEO (SERP-Test), Search Console", date: feature.date }
        : { kind: "snippet", confidence: "möglich", text: "Titel und Beschreibung werden seltener angeklickt.", evidence: ctrText, source: "Search Console" },
    );
  }

  causes.sort((left, right) => WEIGHT[left.confidence] - WEIGHT[right.confidence]);
  if (causes.length) return { status: "ok", note: "", causes: causes.slice(0, MAX_CAUSES) };
  return { status: worse ? "unklar" : "ok", note: worse ? "Ursache unklar – es gibt keinen passenden Beleg." : "Verbessert, ohne eindeutigen Auslöser.", causes };
}
