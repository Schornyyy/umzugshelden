"use client";

import type { SeoSiteSummary } from "@/types/seo/SeoCenter";
import { MapPin } from "lucide-react";
import Link from "next/link";

/** Warum wir in Google Maps nicht überall sichtbar sind – nach Entfernung und Ursache. */
export default function SeoMapsVisibility({ maps, userId }: { maps: SeoSiteSummary["mapsVisibility"]; userId: string }) {
  if (!maps.checked) return null;
  const { profile, byDistance = [], topReasons = [], notVisible = [] } = maps;
  const hidden = maps.checked - maps.visible;
  return (
    <section className='rounded-xl border border-slate-200 bg-white p-5'>
      <h3 className='flex items-center gap-2 font-semibold text-slate-950'><MapPin className='h-4 w-4 text-blue-700' /> Google-Maps-Sichtbarkeit: warum nicht überall?</h3>
      <p className='mt-1 text-sm text-slate-600'>
        Google zeigt im Kartenbereich vor allem Anbieter <strong>nahe am Suchenden</strong>, gewichtet danach Relevanz (Kategorie, Leistungen)
        und Bekanntheit (Bewertungen, Fotos). Geprüft wird je Ort mit dem Gattungs-Keyword (z. B. „Umzugsunternehmen“) aus Sicht des Ortes.
      </p>

      {profile && (
        <div className='mt-4 flex flex-wrap gap-x-6 gap-y-1 rounded-lg bg-slate-50 p-3 text-sm text-slate-700'>
          <span><span className='text-slate-500'>Profil:</span> <strong>{profile.title}</strong>{profile.source === "fallback" && " (nicht in Maps gefunden – Firmenadresse verwendet)"}</span>
          <span><span className='text-slate-500'>Kategorie:</span> {profile.category || "–"}{profile.additionalCategories.length > 0 && ` + ${profile.additionalCategories.join(", ")}`}</span>
          <span><span className='text-slate-500'>Bewertungen:</span> {profile.rating ?? "–"}★ · {profile.reviews}</span>
          <span><span className='text-slate-500'>Fotos:</span> {profile.photos}</span>
          <span><span className='text-slate-500'>Beansprucht:</span> {profile.claimed ? "ja" : "nein"}</span>
        </div>
      )}

      <div className='mt-4 grid gap-4 lg:grid-cols-2'>
        <div>
          <p className='text-sm font-medium text-slate-900'>Sichtbar nach Entfernung zum Profil-Standort</p>
          <table className='mt-2 w-full text-sm'>
            <thead className='text-xs uppercase text-slate-500'>
              <tr><th className='py-1 text-left'>Entfernung</th><th className='py-1 text-right'>sichtbar</th><th className='w-1/2 py-1 pl-3' /></tr>
            </thead>
            <tbody className='divide-y divide-slate-100'>
              {byDistance.map((band) => {
                const share = band.checked ? band.visible / band.checked : 0;
                return (
                  <tr key={band.label}>
                    <td className='py-1.5 text-slate-700'>{band.label}</td>
                    <td className='py-1.5 text-right font-semibold text-slate-900'>{band.checked ? `${band.visible}/${band.checked}` : "–"}</td>
                    <td className='py-1.5 pl-3'>
                      {band.checked > 0 && (
                        <div className='h-2 rounded-full bg-slate-100' role='img' aria-label={`${Math.round(share * 100)} % sichtbar`}>
                          <div className='h-2 rounded-full bg-blue-600' style={{ width: `${Math.max(share * 100, 2)}%` }} />
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div>
          <p className='text-sm font-medium text-slate-900'>Häufigste Ursachen ({hidden} Orte nicht sichtbar)</p>
          <ul className='mt-2 space-y-1 text-sm'>
            {topReasons.map((reason) => (
              <li key={reason.factor} className='flex justify-between gap-3'>
                <span className='text-slate-700'>{reason.factor}</span>
                <span className='text-slate-500'>{reason.count} Orte</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {notVisible.length > 0 && (
        <details className='mt-4'>
          <summary className='cursor-pointer text-sm font-medium text-slate-900'>Nicht sichtbare Orte – nächstgelegene zuerst (dort ist Sichtbarkeit am ehesten erreichbar)</summary>
          <ul className='mt-2 max-h-80 space-y-2 overflow-auto text-sm'>
            {notVisible.map((entry) => (
              <li key={entry.pageId}>
                <Link href={`/admin/${encodeURIComponent(userId)}/seo/${entry.pageId}`} className='font-medium text-blue-700 hover:underline'>{entry.location}</Link>
                <span className='text-slate-500'> · {entry.distanceKm.toLocaleString("de-DE")} km</span>
                <span className='block text-xs text-slate-600'>{entry.reason}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
