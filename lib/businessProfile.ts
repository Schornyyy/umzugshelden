/**
 * Firmendaten, abgeglichen mit dem Google-Unternehmensprofil (Stand 19.12.2026).
 * Footer, Schema und Bewertungslinks lesen von hier – bei Änderungen im
 * Google-Profil nur diese Datei anpassen.
 */

/** Feste Kunden-ID (CID) des Google-Eintrags. */
export const GOOGLE_MAPS_CID = "12177313845833740476";
export const GOOGLE_BUSINESS_PROFILE_URL = `https://maps.google.com/?cid=${GOOGLE_MAPS_CID}`;

/** Öffnungszeiten wie im Google-Profil: Montag bis Samstag 8 bis 18 Uhr. */
export const BUSINESS_HOURS = {
  days: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
  opens: "08:00",
  closes: "18:00",
  label: "Mo. – Sa.: 08:00 – 18:00",
} as const;

/** Beschreibung angelehnt an den Text im Google-Profil. */
export const BUSINESS_DESCRIPTION =
  "Umzugshelden aus Drolshagen: Umzüge, Seniorenumzüge, Entrümpelungen, Haushaltsauflösungen, Möbelmontage und Anstricharbeiten im Kreis Olpe und im Siegerland.";

/**
 * Kerngebiet rund um den Firmensitz Drolshagen (etwa 30 km). Startseite und
 * Leistungsseiten verlinken gezielt diese Orte, damit die Seiten dort Gewicht bekommen.
 */
export const CORE_SERVICE_CITIES = [
  "Olpe",
  "Drolshagen",
  "Attendorn",
  "Lennestadt",
  "Wenden",
  "Finnentrop",
  "Kirchhundem",
  "Meinerzhagen",
  "Siegen",
  "Kreuztal",
  "Freudenberg",
  "Plettenberg",
] as const;
