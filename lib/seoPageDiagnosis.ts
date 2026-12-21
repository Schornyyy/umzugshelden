import { expectedCtr } from "@/lib/seoOpportunities";
import type {
  SeoCenterPage,
  SeoCompetitorAnalysis,
  SeoDiagnosisFinding,
  SeoIndexStatus,
  SeoMapsDiagnosis,
  SeoPageDiagnosis,
  SeoPagePosition,
  SeoPageSearchQuery,
  SeoSerpResult,
} from "@/types/seo/SeoCenter";

const decimal = (value: number) => value.toLocaleString("de-DE", { maximumFractionDigits: 1 });
const day = (time: number) => new Date(time).toLocaleDateString("de-DE", { timeZone: "Europe/Berlin" });
const normalize = (value: string) => value.toLocaleLowerCase("de-DE").replace(/\s+/gu, " ").trim();

function median(values: number[]) {
  const sorted = [...values].sort((left, right) => left - right);
  return sorted.length ? sorted[Math.floor(sorted.length / 2)] : null;
}

/**
 * Google-Platz einer Seite: die Search Console ist maßgeblich (echte Suchende, viele Orte und Geräte).
 * Der SERP-Test ist nur eine Einzelabfrage und gilt, solange die Search Console keine Daten hat.
 */
export function googlePosition(page: Pick<SeoCenterPage, "gsc" | "rank">): SeoPagePosition {
  if (page.gsc?.impressions && page.gsc.position !== null) return { value: page.gsc.position, source: "gsc", impressions: page.gsc.impressions };
  return { value: page.rank, source: page.rank === null ? null : "serp", impressions: 0 };
}

/**
 * Hat Google die aktuelle Fassung der Seite noch nicht gelesen? Dann ist ein weiterer Umbau sinnlos
 * und eine Erfolgskontrolle misst nur die alte Fassung. Ohne Indexdaten: null (unbekannt).
 */
export function unreadByGoogle(index: SeoIndexStatus | null | undefined, changedAt?: number | null): string | null {
  if (!index) return null;
  if (index.lastCrawlAt === null) return "Google hat die Seite noch nie gelesen";
  const changed = Math.max(changedAt ?? 0, index.contentUpdatedAt ?? 0);
  return changed > index.lastCrawlAt ? `Google hat die Fassung vom ${day(changed)} noch nicht gelesen (letzter Besuch ${day(index.lastCrawlAt)})` : null;
}

export type SeoDiagnosisInput = {
  page: Pick<SeoCenterPage, "path" | "keyword" | "locationName">;
  position: SeoPagePosition;
  index: SeoIndexStatus | null;
  /** Suchanfragen, für die die Seite zuständig ist oder rankt (Search Console). */
  queries: SeoPageSearchQuery[];
  serp: SeoSerpResult[];
  serpFeatures: string[];
  isPortal: (domain: string) => boolean;
  competitors: SeoCompetitorAnalysis | null;
  ownMapsRank: number | null;
  maps: SeoMapsDiagnosis | null;
};

const SEVERITY = { hoch: 0, mittel: 1, niedrig: 2 } as const;

function indexFindings({ index, page }: SeoDiagnosisInput): SeoDiagnosisFinding[] {
  if (!index) return [];
  const findings: SeoDiagnosisFinding[] = [];
  if (!index.indexed) {
    const neverRead = index.lastCrawlAt === null;
    findings.push({
      source: "Google-Index",
      severity: "hoch",
      problem: neverRead ? "Google hat diese Seite noch nie gelesen – sie kann nirgends erscheinen." : "Google hat die Seite gelesen, aber nicht in den Index aufgenommen.",
      evidence: `Status laut Search Console: „${index.coverage}“.`,
      fix: neverRead
        ? "In der Search Console oben die Adresse prüfen und „Indexierung beantragen“. Mehr interne Links von starken Seiten (Startseite, Footer, Stadtseite) setzen. Text erst danach ändern."
        : "Google hält die Seite für zu schwach oder zu ähnlich. Eigene Inhalte ergänzen (Projekte, Fotos, Preise aus diesem Ort) oder mit der Stadtseite zusammenlegen.",
    });
    return findings;
  }
  if (index.googleCanonical && index.googleCanonical !== page.path) {
    findings.push({
      source: "Google-Index",
      severity: "hoch",
      problem: `Google wertet diese Seite als Kopie von ${index.googleCanonical}.`,
      evidence: "Von Google gewählte Hauptadresse (Canonical) weicht ab.",
      fix: "Inhalte klar von der anderen Seite unterscheiden oder beide zusammenlegen.",
    });
  }
  const unread = unreadByGoogle(index);
  if (unread) {
    findings.push({
      source: "Google-Index",
      severity: "mittel",
      problem: "Google bewertet noch eine alte Fassung.",
      evidence: `${unread}.`,
      fix: "Nicht weiter umbauen, sondern Indexierung beantragen und die Wirkung danach in der Search Console prüfen.",
    });
  }
  return findings;
}

function searchConsoleFindings({ index, queries, position }: SeoDiagnosisInput): SeoDiagnosisFinding[] {
  const findings: SeoDiagnosisFinding[] = [];
  const money = queries.filter((query) => query.intent === "money" && query.impressions > 0);
  const elsewhere = money.filter((query) => query.matchesKeyword && query.otherPagePath);
  if (elsewhere.length) {
    const hidden = index?.indexed === false;
    const strong = (elsewhere[0].position ?? 100) <= 10;
    findings.push({
      source: "Search Console",
      severity: hidden ? "mittel" : "hoch",
      problem: `Google zeigt für das Thema eine andere eigene Seite: ${elsewhere[0].otherPagePath}.`,
      evidence: elsewhere.slice(0, 3).map((query) => `„${query.query}“ (${query.impressions} Impressionen, Platz ${query.position === null ? "–" : decimal(query.position)})`).join(", "),
      // Eine gut platzierte Seite nie abschwächen, solange diese hier nicht übernehmen kann
      fix:
        hidden || strong
          ? "Die andere Seite nicht abschwächen – sie bringt gerade die Sichtbarkeit. Von dort mit dem Suchbegriff als Linktext hierher verlinken."
          : "Auf der anderen Seite das Thema nur kurz anreißen und mit dem Suchbegriff als Linktext hierher verlinken.",
    });
  }
  const own = money.filter((query) => !query.otherPagePath);
  if (!money.length && index?.indexed) {
    findings.push({
      source: "Search Console",
      severity: "hoch",
      problem: "Kaufanfragen: keine einzige Einblendung in 28 Tagen.",
      evidence: "Die Seite ist im Index, Google hält sie aber für keine Kaufanfrage für passend genug.",
      fix: "Vertrauen und lokale Belege stärken: Projekte aus dem Ort, Bewertungen mit Ortsnamen, Links von örtlichen Seiten.",
    });
  }
  const near = own.filter((query) => query.position !== null && query.position > 3 && query.position <= 20).sort((left, right) => right.impressions - left.impressions);
  if (near.length) {
    findings.push({
      source: "Search Console",
      severity: "mittel",
      problem: `${near.length === 1 ? "Eine Kaufanfrage steht" : `${near.length} Kaufanfragen stehen`} auf Platz 4–20 – sichtbar, aber fast ohne Klicks.`,
      evidence: near.slice(0, 3).map((query) => `„${query.query}“ Platz ${decimal(query.position!)} (${query.impressions} Impressionen, ${query.clicks} Klicks)`).join(", "),
      fix: "Genau diese Anfragen in Title, H1 und erstem Absatz beantworten.",
    });
  }
  const far = own.filter((query) => query.position !== null && query.position > 20);
  if (far.length && !near.length) {
    findings.push({
      source: "Search Console",
      severity: "hoch",
      problem: "Kaufanfragen stehen erst ab Seite 3 – dort klickt niemand.",
      evidence: far.slice(0, 3).map((query) => `„${query.query}“ Platz ${decimal(query.position!)}`).join(", "),
      fix: "Hier fehlt vor allem Vertrauen (Bewertungen, Links, lokale Nachweise), nicht Text.",
    });
  }
  const weakSnippet = queries.find((query) => !query.otherPagePath && query.position !== null && query.position <= 5 && query.impressions >= 30 && query.clicks / query.impressions < expectedCtr(query.position) / 2);
  if (weakSnippet) {
    findings.push({
      source: "Search Console",
      severity: "mittel",
      problem: "Gute Platzierung, aber kaum Klicks: Title und Description überzeugen nicht.",
      evidence: `„${weakSnippet.query}“: Platz ${decimal(weakSnippet.position!)}, ${weakSnippet.impressions} Impressionen, ${weakSnippet.clicks} Klicks.`,
      fix: "Title mit Ort und konkretem Nutzen, Description mit klarer Handlungsaufforderung.",
    });
  }
  if (position.source === "serp" && money.length === 0 && !index) {
    findings.push({ source: "Search Console", severity: "niedrig", problem: "Noch keine Search-Console-Daten für diese Seite.", evidence: `Der einzelne SERP-Test zeigt Platz ${position.value}.`, fix: "Platzierung erst beurteilen, wenn die Search Console Werte liefert." });
  }
  return findings;
}

function competitorFindings({ competitors, serp, isPortal }: SeoDiagnosisInput): SeoDiagnosisFinding[] {
  const own = competitors?.own;
  const top = competitors?.competitors ?? [];
  const findings: SeoDiagnosisFinding[] = [];
  if (own && top.length >= 2) {
    const majority = (test: (profile: (typeof top)[number]) => boolean) => top.filter(test);
    const compare = (label: string, test: (profile: (typeof top)[number]) => boolean, severity: SeoDiagnosisFinding["severity"], fix: string) => {
      const having = majority(test);
      if (test(own) || having.length * 2 <= top.length) return;
      findings.push({ source: "Top 5", severity, problem: `${label} fehlt bei uns.`, evidence: `${having.length} von ${top.length} Top-Seiten haben es: ${having.map((profile) => profile.domain).join(", ")}.`, fix });
    };
    compare("Keyword im Title", (profile) => profile.features.keywordInTitle, "hoch", "Suchbegriff mit Ort an den Anfang des Titles.");
    compare("Keyword in der H1", (profile) => profile.features.keywordInH1, "mittel", "Suchbegriff mit Ort in die Hauptüberschrift.");
    compare("Preisangabe", (profile) => profile.features.pricing, "mittel", "Echte Beispielpreise aus eigenen Aufträgen nennen (keine erfundenen).");
    compare("Übersichtstabelle", (profile) => profile.features.tables > 0, "niedrig", "Leistungen oder Preise als Tabelle zeigen.");
    compare("Kundenbewertungen", (profile) => profile.features.reviews, "mittel", "Google-Bewertungen auf der Seite einbinden.");
    compare("FAQ", (profile) => profile.features.faq, "niedrig", "Echte Kundenfragen beantworten.");
    compare("Anklickbare Telefonnummer", (profile) => profile.features.phoneLinks > 0, "hoch", "Telefonnummer oben auf der Seite anklickbar machen.");

    const words = median(top.map((profile) => profile.wordCount));
    if (words && own.wordCount > words * 1.8) {
      findings.push({
        source: "Top 5",
        severity: "mittel",
        problem: "Unsere Seite ist deutlich länger als die Top 5 – mehr Text ist hier nicht der Hebel.",
        evidence: `Wir ${own.wordCount} Wörter, Top 5 im Mittel ${words}.`,
        fix: "Allgemeine Absätze streichen, das Wichtige nach oben: Leistung, Ort, Preisrahmen, Telefon, Projekt aus der Gegend.",
      });
    } else if (words && own.wordCount < words * 0.6) {
      findings.push({ source: "Top 5", severity: "mittel", problem: "Unsere Seite behandelt das Thema deutlich knapper als die Top 5.", evidence: `Wir ${own.wordCount} Wörter, Top 5 im Mittel ${words}.`, fix: "Fehlende Themen der Top 5 ergänzen (siehe Themenabdeckung)." });
    }
    const missing = (competitors?.terms ?? []).filter((term) => term.status === "fehlt" && term.coverage * 2 > top.length).map((term) => term.term);
    if (missing.length >= 3) {
      findings.push({ source: "Top 5", severity: "niedrig", problem: "Begriffe, die die meisten Top-Seiten nutzen, kommen bei uns nicht vor.", evidence: missing.slice(0, 8).join(", "), fix: "Nur aufgreifen, was wir wirklich anbieten." });
    }
  }
  const portals = serp.slice(0, 5).filter((result) => !result.isOwn && isPortal(result.domain));
  if (portals.length >= 2) {
    findings.push({
      source: "Top 5",
      severity: "niedrig",
      problem: `${portals.length} der Top 5 sind Portale – die überholt man mit einer eigenen Seite schwer.`,
      evidence: portals.map((result) => `${result.rank}. ${result.domain}`).join(", "),
      fix: "Dort ein vollständiges Profil anlegen: bringt Anfragen und Verweise auf unsere Seite.",
    });
  }
  return findings;
}

function mapsFindings({ serpFeatures, ownMapsRank, maps, page }: SeoDiagnosisInput): SeoDiagnosisFinding[] {
  if (!serpFeatures.includes("local_pack") || (ownMapsRank !== null && ownMapsRank <= 3)) return [];
  const reason = maps?.reasons[0]?.text;
  return [
    {
      source: "Google Maps",
      severity: "hoch",
      problem: `Der Kartenblock mit drei Firmen steht über den normalen Treffern – wir sind dort nicht dabei.`,
      evidence: `${ownMapsRank === null ? `In ${page.locationName} auf der Karte nicht sichtbar` : `Auf der Karte Platz ${ownMapsRank}`}.${reason ? ` ${reason}` : ""}`,
      fix: maps?.actions[0] ?? "Bewertungen, Fotos und Leistungen im Google-Unternehmensprofil ausbauen.",
    },
  ];
}

/** Klare Diagnose einer Seite aus Google-Index, Search Console, Top 5 und Maps – ohne KI, nur mit Belegen. */
export function diagnoseSeoPage(input: SeoDiagnosisInput): SeoPageDiagnosis {
  const findings = [...indexFindings(input), ...searchConsoleFindings(input), ...mapsFindings(input), ...competitorFindings(input)].sort(
    (left, right) => SEVERITY[left.severity] - SEVERITY[right.severity],
  );
  return { position: input.position, index: input.index, findings, rewriteBlockedReason: unreadByGoogle(input.index) };
}

/** Rankt die Seite für ihr Ziel-Keyword laut Search Console? (für Prompt und Anzeige) */
export function keywordQuery(queries: SeoPageSearchQuery[], keyword: string) {
  return queries.find((query) => normalize(query.query) === normalize(keyword)) ?? null;
}
