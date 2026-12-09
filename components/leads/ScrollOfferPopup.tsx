"use client";

import CallbackLeadForm from "@/components/leads/CallbackLeadForm";
import { trackGoogleAnalyticsEvent } from "@/lib/googleAnalytics";
import { CALLBACK_PROMISE, hasSubmittedLead, LEAD_FORM_ANCHOR, LEAD_SUBMITTED_EVENT } from "@/lib/leadContact";
import { ArrowRight, X } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";

const DISMISSED_KEY = "uh_offer_popup_dismissed_at";
const DISMISS_FOR_MS = 7 * 24 * 60 * 60 * 1_000;
const MOBILE_QUERY = "(max-width: 767px)";

type Props = {
  title: string;
  text: string;
  buttonLabel: string;
  source: string;
  trackingSource: string;
  serviceLabel: string;
  cityName?: string;
  /** Anteil der Seite, ab dem das Angebot erscheint (0–1). */
  scrollDepth?: number;
};

function recentlyDismissed() {
  try {
    return Date.now() - Number(window.localStorage.getItem(DISMISSED_KEY) || 0) < DISMISS_FOR_MS;
  } catch {
    return false;
  }
}

/** Ist das Anfrageformular der Seite gerade sichtbar? Dann kein zusätzliches Angebot. */
function formInView() {
  const form = document.getElementById(LEAD_FORM_ANCHOR);
  if (!form) return false;
  const box = form.getBoundingClientRect();
  return box.top < window.innerHeight && box.bottom > 0;
}

/**
 * Angebot beim Scrollen: Desktop als Dialog, Mobil als kleine Karte am unteren Rand,
 * die erst auf Tippen das Formular öffnet (Google wertet verdeckende Mobil-Popups ab).
 * Erscheint einmal, nicht nach einer Anfrage und 7 Tage nicht nach dem Schließen.
 */
export default function ScrollOfferPopup({ title, text, buttonLabel, source, trackingSource, serviceLabel, cityName, scrollDepth = 0.4 }: Props) {
  const [mode, setMode] = useState<"hidden" | "teaser" | "open">("hidden");
  const shownRef = useRef(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleId = useId();

  const dismiss = useCallback(() => {
    try {
      window.localStorage.setItem(DISMISSED_KEY, String(Date.now()));
    } catch {
      // ohne Speicher gilt das Schließen nur für diesen Seitenaufruf
    }
    trackGoogleAnalyticsEvent("offer_popup_closed", { source: trackingSource });
    setMode("hidden");
  }, [trackingSource]);

  useEffect(() => {
    if (recentlyDismissed() || hasSubmittedLead()) return;
    const onScroll = () => {
      if (shownRef.current) return;
      const scrollable = document.documentElement.scrollHeight - window.innerHeight;
      if (scrollable <= 0 || window.scrollY / scrollable < scrollDepth || formInView()) return;
      shownRef.current = true;
      const mobile = window.matchMedia(MOBILE_QUERY).matches;
      setMode(mobile ? "teaser" : "open");
      trackGoogleAnalyticsEvent("offer_popup_shown", { source: trackingSource, variant: mobile ? "teaser" : "dialog" });
    };
    const onLead = () => {
      shownRef.current = true;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener(LEAD_SUBMITTED_EVENT, onLead);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener(LEAD_SUBMITTED_EVENT, onLead);
    };
  }, [scrollDepth, trackingSource]);

  // Dialog: Escape schließt, Fokus ins Formular, Hintergrund nicht scrollbar
  useEffect(() => {
    if (mode !== "open") return;
    const previous = document.activeElement as HTMLElement | null;
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    dialogRef.current?.querySelector<HTMLElement>("input, button")?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") dismiss();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", onKey);
      previous?.focus?.();
    };
  }, [mode, dismiss]);

  if (mode === "hidden") return null;

  if (mode === "teaser") {
    return (
      // Oberhalb der mobilen Aktionsleiste (MobileStickyCta, nur < 640 px sichtbar)
      <div data-lead-ui='true' className='fixed inset-x-3 bottom-[5.5rem] z-40 rounded-xl bg-navy p-4 text-white shadow-2xl sm:bottom-3 md:hidden'>
        <button type='button' onClick={dismiss} aria-label='Angebot schließen' className='absolute right-2 top-2 rounded p-1.5 text-gray-300 hover:text-white'>
          <X size={18} />
        </button>
        <p className='pr-8 font-sans text-base font-bold'>{title}</p>
        <p className='mt-0.5 text-xs text-gray-300'>Kostenlos & unverbindlich – {CALLBACK_PROMISE}.</p>
        <button
          type='button'
          onClick={() => {
            trackGoogleAnalyticsEvent("offer_popup_opened", { source: trackingSource });
            setMode("open");
          }}
          className='mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-bold text-white'>
          {buttonLabel} <ArrowRight size={17} />
        </button>
      </div>
    );
  }

  return (
    <div className='fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 md:items-center md:p-6' onClick={dismiss}>
      <div
        ref={dialogRef}
        role='dialog'
        aria-modal='true'
        aria-labelledby={titleId}
        data-lead-ui='true'
        onClick={(event) => event.stopPropagation()}
        className='relative max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-white p-6 shadow-2xl md:max-w-lg md:rounded-2xl md:p-8'>
        <button type='button' onClick={dismiss} aria-label='Schließen' className='absolute right-3 top-3 rounded p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900'>
          <X size={20} />
        </button>
        <p id={titleId} className='sr-only'>{title}</p>
        <CallbackLeadForm
          source={`${source} (Popup)`}
          trackingSource={`${trackingSource}_popup`}
          serviceLabel={serviceLabel}
          cityName={cityName}
          title={title}
          description={text}
        />
      </div>
    </div>
  );
}
