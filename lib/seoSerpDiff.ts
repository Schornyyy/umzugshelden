/** Veränderungen zwischen zwei Top-5-Abfragen (SERP-Test) eines Hauptkeywords. */

export type SerpEntry = { rank: number; domain: string; url: string; title: string; portal: boolean };
export type SerpSnapshot = { at: number; keyword: string; ownRank: number | null; top: SerpEntry[]; features: string[] };

export type SerpChange = {
  kind: "neu" | "aufgestiegen" | "abgestiegen" | "raus" | "block-neu" | "block-weg";
  domain?: string;
  rank?: number;
  portal?: boolean;
  feature?: string;
  /** Steht (jetzt) vor unserer Seite. */
  aboveUs?: boolean;
  text: string;
};

/** Gespeichert werden die Top 10; Veränderungen (Ereignisse, Ursachen) zählen nur in den Top 5. */
export const TOP_CHANGES = 5;
const topFive = (snapshot: SerpSnapshot) => snapshot.top.filter((entry) => entry.rank <= TOP_CHANGES);

/** Alle Blöcke der Ergebnisseite mit deutschem Namen (für die SERP-Ansicht). */
export const SERP_FEATURE_LABELS: Record<string, string> = {
  local_pack: "Kartenblock",
  map: "Karte",
  ai_overview: "KI-Übersicht",
  people_also_ask: "Weitere Fragen",
  paid: "Anzeigen",
  images: "Bilder",
  video: "Videos",
  short_videos: "Kurzvideos",
  related_searches: "Ähnliche Suchen",
  knowledge_graph: "Infokasten",
  featured_snippet: "Hervorgehobenes Snippet",
  top_stories: "Schlagzeilen",
  local_services: "Lokale Dienstleister",
  discussions_and_forums: "Foren",
  perspectives: "Erfahrungen",
  shopping: "Shopping",
  people_also_search: "Ähnliche Suchen",
  google_reviews: "Google-Bewertungen",
  third_party_reviews: "Bewertungen anderer Seiten",
  compare_sites: "Vergleichsportale",
  found_on_web: "Auch im Web",
  top_sights: "Sehenswürdigkeiten",
  events: "Veranstaltungen",
  jobs: "Jobs",
  visual_stories: "Web Stories",
};

/** Blöcke der Ergebnisseite, die Klicks abziehen. */
const FEATURES: Record<string, string> = { local_pack: "Kartenblock", ai_overview: "KI-Übersicht", map: "Kartenblock" };
export const featureNames = (features: string[]) => [...new Set(features.flatMap((feature) => (FEATURES[feature] ? [FEATURES[feature]] : [])))];

const RANK_STEP = 2;

const bestByDomain = (entries: SerpEntry[]) => {
  const map = new Map<string, SerpEntry>();
  for (const entry of entries) if (!map.has(entry.domain) || map.get(entry.domain)!.rank > entry.rank) map.set(entry.domain, entry);
  return map;
};

export function diffSerp(previous: SerpSnapshot, current: SerpSnapshot, ownDomain: string): SerpChange[] {
  if (previous.keyword !== current.keyword) return [];
  const before = bestByDomain(topFive(previous).filter((entry) => entry.domain !== ownDomain));
  const after = bestByDomain(topFive(current).filter((entry) => entry.domain !== ownDomain));
  const aboveUs = (rank: number) => current.ownRank === null || rank < current.ownRank;
  const changes: SerpChange[] = [];
  for (const [domain, entry] of after) {
    const old = before.get(domain);
    const base = { domain, rank: entry.rank, portal: entry.portal, aboveUs: aboveUs(entry.rank) };
    if (!old) changes.push({ ...base, kind: "neu", text: `${entry.portal ? "Neues Portal" : "Neu"} in den Top 5: ${domain} (Platz ${entry.rank})` });
    else if (old.rank - entry.rank >= RANK_STEP) changes.push({ ...base, kind: "aufgestiegen", text: `${domain} steigt von Platz ${old.rank} auf ${entry.rank}` });
    else if (entry.rank - old.rank >= RANK_STEP) changes.push({ ...base, kind: "abgestiegen", text: `${domain} fällt von Platz ${old.rank} auf ${entry.rank}` });
  }
  for (const [domain, entry] of before) {
    if (!after.has(domain)) changes.push({ kind: "raus", domain, rank: entry.rank, portal: entry.portal, text: `${domain} ist aus den Top 5 verschwunden` });
  }
  const oldFeatures = featureNames(previous.features);
  const newFeatures = featureNames(current.features);
  for (const feature of newFeatures.filter((name) => !oldFeatures.includes(name))) changes.push({ kind: "block-neu", feature, text: `${feature} erscheint jetzt` });
  for (const feature of oldFeatures.filter((name) => !newFeatures.includes(name))) changes.push({ kind: "block-weg", feature, text: `${feature} ist weggefallen` });
  return changes;
}

/** Abfragen mit mindestens so viel Abstand zählen als eigene Beobachtung. */
export const MIN_GAP_MS = 2 * 86_400_000;
const EARLIER = 3;

export type ConfirmedChange = SerpChange & { at: number };

/**
 * Googles Ergebnisse schwanken von Abfrage zu Abfrage stark. Als Veränderung zählt deshalb nur, was
 * zwei Abfragen nacheinander zeigen: neu vor uns (vorher in keiner der früheren Abfragen) bzw. ein
 * Block, der jetzt zweimal da ist und vorher fehlte – oder umgekehrt.
 */
export function confirmedChanges(snapshots: SerpSnapshot[], index: number, ownDomain: string): ConfirmedChange[] {
  if (index < 2) return [];
  const [first, second] = [snapshots[index - 1], snapshots[index]];
  const earlier = snapshots.slice(Math.max(0, index - 1 - EARLIER), index - 1).filter((entry) => entry.keyword === second.keyword);
  if (!earlier.length || first.keyword !== second.keyword) return [];
  const changes: ConfirmedChange[] = [];
  const domains = (snapshot: SerpSnapshot) => new Set(topFive(snapshot).map((entry) => entry.domain));
  const before = earlier.map(domains);
  const confirmed = domains(first);
  for (const entry of bestByDomain(topFive(second).filter((candidate) => candidate.domain !== ownDomain)).values()) {
    const aboveUs = second.ownRank === null || entry.rank < second.ownRank;
    if (!aboveUs || !confirmed.has(entry.domain) || before.some((set) => set.has(entry.domain))) continue;
    changes.push({ kind: "neu", at: first.at, domain: entry.domain, rank: entry.rank, portal: entry.portal, aboveUs, text: `${entry.portal ? "Neues Portal" : "Neu"} in den Top 5: ${entry.domain} (Platz ${entry.rank})` });
  }
  const names = (snapshot: SerpSnapshot) => featureNames(snapshot.features);
  const older = earlier.map(names);
  for (const feature of names(second).filter((name) => names(first).includes(name) && !older.some((list) => list.includes(name)))) {
    changes.push({ kind: "block-neu", at: first.at, feature, text: `${feature} erscheint jetzt` });
  }
  for (const feature of older.at(-1)!.filter((name) => !names(first).includes(name) && !names(second).includes(name) && older.every((list) => list.includes(name)))) {
    changes.push({ kind: "block-weg", at: first.at, feature, text: `${feature} ist weggefallen` });
  }
  return changes;
}
