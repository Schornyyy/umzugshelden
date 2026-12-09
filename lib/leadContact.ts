/** Kontaktdaten und Rückruf-Versprechen für alle Anfrage-Elemente. */
export const LEAD_PHONE_HREF = "tel:+4915168567708";
export const LEAD_PHONE_LABEL = "+49 151 68567708";
export const CALLBACK_PROMISE = "Rückruf innerhalb von 60 Minuten";
/** Anker des Anfrageformulars im Hero; CTAs und mobile Leiste springen dorthin. */
export const LEAD_FORM_ANCHOR = "angebot";

const LEAD_SUBMITTED_KEY = "uh_lead_submitted_at";
export const LEAD_SUBMITTED_EVENT = "uh:lead-submitted";

/** Merkt sich eine abgeschickte Anfrage im Browser (dann keine Angebots-Popups mehr). */
export function markLeadSubmitted() {
  try {
    window.localStorage.setItem(LEAD_SUBMITTED_KEY, String(Date.now()));
  } catch {
    // Speicher blockiert (privater Modus) – Popup wird dann nur in dieser Sitzung unterdrückt
  }
  window.dispatchEvent(new Event(LEAD_SUBMITTED_EVENT));
}

export function hasSubmittedLead(withinMs = 30 * 24 * 60 * 60 * 1_000) {
  try {
    return Date.now() - Number(window.localStorage.getItem(LEAD_SUBMITTED_KEY) || 0) < withinMs;
  } catch {
    return false;
  }
}
