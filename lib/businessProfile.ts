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

/** Firmensitz – so auch in allen KI-Vorgaben (nie „Sitz in Olpe“ o. Ä. behaupten). */
export const FIRM_LOCATION = "Drolshagen (Kreis Olpe)";

/** Beschreibung angelehnt an den Text im Google-Profil. */
export const BUSINESS_DESCRIPTION =
  "Umzugshelden aus Drolshagen: Umzüge, Seniorenumzüge, Entrümpelungen, Haushaltsauflösungen, Möbelmontage und Anstricharbeiten im Kreis Olpe und im Siegerland.";

/**
 * Belegte Zusage (vom Inhaber bestätigt am 25.12.2026): Kunden erhalten ein
 * Festpreis-Angebot, der angebotene Preis ist garantiert. Andere Garantien sind nicht belegt.
 */
export const FIXED_PRICE_GUARANTEE =
  "Festpreisgarantie: Kunden erhalten ein Festpreis-Angebot, der angebotene Preis gilt verbindlich.";

/**
 * Kerngebiet rund um den Firmensitz Drolshagen (etwa 30 km) innerhalb des
 * Einsatzgebiets (SERVICE_RADIUS_KM = 50 km in statics/Lists). Startseite und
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

/** Orte im Footer (auf jeder Seite): Siegen hat mit Abstand die meiste Nachfrage, danach der Kreis Olpe. */
export const FOOTER_CITIES = ["Siegen", "Olpe", "Attendorn", "Lennestadt", "Drolshagen", "Wenden", "Meinerzhagen", "Plettenberg"] as const;
