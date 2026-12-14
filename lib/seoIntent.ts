import { cities } from "@/statics/Lists";
import type { SeoCenterPage } from "@/types/seo/SeoCenter";

/**
 * Suchabsicht einer Anfrage: "money" = direkte Kaufabsicht (z. B. „entrümpelung olpe“, „umzugsfirma attendorn“),
 * "info" = Informationssuche (z. B. „sperrmüll anmelden siegen“), "brand" = Suche nach Umzugshelden.
 * Regelbasiert und ohne KI, damit es überall gleich und kostenlos funktioniert.
 */
export type SeoIntent = "money" | "info" | "brand";

const normalize = (value: string) => value.toLocaleLowerCase("de-DE").replace(/ae/gu, "ä").replace(/oe/gu, "ö").replace(/ue/gu, "ü");

const BRAND = /umzugsheld/u;
/** Eindeutig behördlich/informativ – egal, was sonst in der Anfrage steht. */
const HARD_INFO = /wertstoffhof|recyclinghof|bauhof|müllabfuhr|abfuhrkalender|abfallkalender|öffnungszeit|anmeld|termin|sperrmüllkarte|gelbe sack|schadstoffmobil/u;
/** Eher informativ, außer es kommt ein klares Kaufsignal dazu. */
const SOFT_INFO = /sperrmüll|checkliste|tipps?\b|ratgeber|anleitung|selber|selbst|\bwie\b|\bwas\b|\bwarum\b|\bwann\b|bedeutung|definition|pflicht|steuer|absetzen|kündigung|ummelden|vorlage|muster/u;
/** Kaufsignal: Anbieter, Preis, Auftrag. */
const COMMERCIAL = /firma|firmen|unternehmen|service|dienst|anbieter|angebot|preis|\bkosten\b|günstig|lassen|beauftragen|buchen|in der nähe|helfer|profi/u;
/** Sperrmüll ist fast immer die kommunale Abholung – Kaufabsicht nur, wenn jemand es erledigen lassen will. */
const SPERRMUELL_COMMERCIAL = /lassen|firma|unternehmen|entrümpel|dienst|service/u;
/** Leistungen, mit denen Umzugshelden Geld verdient. */
const SERVICE = /umzug|umzüge|umzieh|möbelpacker|möbeltaxi|möbeltransport|transport|entrümpel|haushaltsauflösung|wohnungsauflösung|hausauflösung|räumung|messie|seniorenumzug|möbelmontage|möbel.*(aufbau|abbau|montage)|küchenmontage|maler|anstrich|streich|renovier|tapezier|schönheitsrepar/u;

export function keywordIntent(query: string): SeoIntent {
  const value = normalize(query);
  if (BRAND.test(value)) return "brand";
  if (HARD_INFO.test(value) || /kostenlos|gratis|umsonst/u.test(value)) return "info";
  if (value.includes("sperrmüll") && !SPERRMUELL_COMMERCIAL.test(value)) return "info";
  const commercial = COMMERCIAL.test(value);
  if (SOFT_INFO.test(value) && !commercial) return "info";
  return SERVICE.test(value) || commercial ? "money" : "info";
}

/** Money Pages: Seiten, die direkt Anfragen bringen sollen (Start-, Leistungs-, Stadt- und Landingpages). */
const MONEY_STATIC = /^\/(umzugsservice|entruempelung|entrümpelung|anstricharbeiten|moebel-service|senior-umzug|kontakt)$/u;

export function isMoneyPage(page: Pick<SeoCenterPage, "pageType" | "path">) {
  if (["home", "stadt", "stadt-service", "seo-landing"].includes(page.pageType)) return true;
  return page.pageType === "static" && MONEY_STATIC.test(page.path);
}

const CITY_NAMES = cities.map((city) => normalize(city));

/** Nennt die Anfrage einen Ort aus unserem Einsatzgebiet (oder „in der Nähe“)? */
export function isLocalQuery(query: string) {
  const value = normalize(query);
  return /in der nähe|umgebung von|\bnahe\b/u.test(value) || CITY_NAMES.some((city) => new RegExp(`(?:^|[^a-zäöüß])${city.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")}(?:$|[^a-zäöüß])`, "u").test(value));
}
