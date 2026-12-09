"use client";

import { SEO_PRIORITY_STYLES } from "@/lib/seoCenterLabels";
import type { SeoCenterAudit, SeoFixType } from "@/types/seo/SeoCenter";
import { Check } from "lucide-react";
import type { ReactNode } from "react";
import SeoCompetitorReport from "./SeoCompetitorReport";

const FIX_LABELS: Record<SeoFixType, string> = {
  meta: "per KI: Meta",
  content: "per KI: Inhalt",
  faq: "per KI: FAQ",
  manual: "manuell",
};

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className='rounded-xl border border-slate-200 bg-white p-5'>
      <h3 className='font-semibold text-slate-950'>{title}</h3>
      <div className='mt-3'>{children}</div>
    </section>
  );
}

/** Unsere Werte im Vergleich zum Durchschnitt der analysierbaren Top-Seiten. */
function MetricsComparison({ audit }: { audit: SeoCenterAudit }) {
  const own = audit.ownMetrics;
  const competitors = audit.competitorMetrics;
  if (!own || !competitors.length) {
    return <p className='text-sm text-slate-500'>Für einen Vergleich konnten nicht genug Seiten geladen werden.</p>;
  }
  const average = (pick: (metrics: (typeof competitors)[number]) => number) =>
    Math.round(competitors.reduce((sum, metrics) => sum + pick(metrics), 0) / competitors.length);
  const rows: Array<[string, number | string, number | string]> = [
    ["Wörter", own.wordCount, average((metrics) => metrics.wordCount)],
    ["H2-Überschriften", own.headings.h2.length, average((metrics) => metrics.headings.h2.length)],
    ["Keyword im Text", own.trackedKeywords[0]?.count ?? 0, average((metrics) => metrics.trackedKeywords[0]?.count ?? 0)],
    ["Title-Länge", own.titleLength, average((metrics) => metrics.titleLength)],
    ["Bilder", own.images, average((metrics) => metrics.images)],
    ["Interne Links", own.internalLinks, average((metrics) => metrics.internalLinks)],
    ["Schema-Typen", own.schemaTypes.length, average((metrics) => metrics.schemaTypes.length)],
    ["Technik-Score", own.score, average((metrics) => metrics.score)],
  ];
  return (
    <table className='w-full text-sm'>
      <thead className='text-xs uppercase text-slate-500'>
        <tr><th className='py-1 text-left'>Kennzahl</th><th className='py-1 text-right'>Wir</th><th className='py-1 text-right'>Ø Top-Seiten ({competitors.length})</th></tr>
      </thead>
      <tbody className='divide-y divide-slate-100'>
        {rows.map(([label, ours, theirs]) => (
          <tr key={label}>
            <td className='py-1.5'>{label}</td>
            <td className={`py-1.5 text-right font-semibold ${Number(ours) < Number(theirs) ? "text-amber-700" : "text-slate-900"}`}>{ours}</td>
            <td className='py-1.5 text-right text-slate-600'>{theirs}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function SeoAuditDetails({ audit }: { audit: SeoCenterAudit }) {
  const { report } = audit;
  return (
    <div className='space-y-4'>
      <SeoCompetitorReport audit={audit} />

      <Card title='Verbesserungen'>
        <p className='text-sm leading-6 text-slate-700'>{report.summary}</p>
        <p className='mt-1 text-xs text-slate-500'>Suchintention: {report.searchIntent}</p>
        <ul className='mt-4 space-y-2'>
          {report.issues.map((issue) => (
            <li key={issue.id} className={`rounded-lg border p-3 text-sm ${SEO_PRIORITY_STYLES[issue.priority]}`}>
              <div className='flex flex-wrap items-center gap-2 text-xs font-semibold uppercase'>
                <span>{issue.priority}</span>
                <span>· {issue.area}</span>
                <span className='rounded bg-white/70 px-1.5 py-0.5 normal-case'>{FIX_LABELS[issue.fix]}</span>
                {issue.appliedAt && <span className='inline-flex items-center gap-1 normal-case text-emerald-700'><Check className='h-3 w-3' /> umgesetzt</span>}
              </div>
              <p className='mt-1'>{issue.finding}</p>
              <p className='mt-1 font-medium'>→ {issue.action}</p>
            </li>
          ))}
        </ul>
        <p className='mt-3 text-xs text-slate-500'>Empfohlene H1: „{report.recommendedH1}“</p>
      </Card>

      <div className='grid gap-4 lg:grid-cols-2'>
        <Card title={`Google Top 10 für „${audit.keyword}“ (${audit.locationName})`}>
          <ol className='space-y-1.5 text-sm'>
            {audit.serp.map((result) => (
              <li key={`${result.rank}-${result.domain}`} className={`rounded px-2 py-1 ${result.isOwn ? "bg-emerald-50 font-semibold text-emerald-800" : ""}`}>
                <span className='mr-2 text-slate-400'>#{result.rank}</span>
                {result.domain}
                <span className='block truncate text-xs font-normal text-slate-500'>{result.title}</span>
              </li>
            ))}
          </ol>
          {audit.ownRank === null && <p className='mt-2 text-xs font-semibold text-red-700'>Umzugshelden ist nicht in den Top 10.</p>}
          {audit.ownRankedUrl && <p className='mt-2 text-xs text-slate-500'>Google zeigt: {audit.ownRankedUrl}</p>}
          {audit.serpFeatures.length > 0 && <p className='mt-2 text-xs text-slate-500'>Suchergebnis-Elemente: {audit.serpFeatures.join(", ")}</p>}
        </Card>
        {!audit.competitorAnalysis && (
          <Card title='Vergleich mit den Top-Seiten'>
            <MetricsComparison audit={audit} />
          </Card>
        )}
        {report.localSeo.length > 0 && audit.competitorAnalysis && (
          <Card title='Local-SEO-Maßnahmen'>
            <ul className='list-disc space-y-1 pl-5 text-sm text-slate-700'>
              {report.localSeo.map((tip) => <li key={tip}>{tip}</li>)}
            </ul>
          </Card>
        )}
      </div>

      <div className='grid gap-4 lg:grid-cols-2'>
        {audit.maps && (
          <Card title={`Google Maps${audit.mapsKeyword ? ` – „${audit.mapsKeyword}“ in ${audit.locationName}` : ""}`}>
            <p className='text-sm'>
              Umzugshelden: {audit.ownMapsRank ? <strong>Platz {audit.ownMapsRank}</strong> : <strong className='text-red-700'>nicht sichtbar</strong>}
              {audit.mapsDiagnosis && <span className='text-slate-500'> · Profil-Standort {audit.mapsDiagnosis.distanceKm.toLocaleString("de-DE")} km entfernt</span>}
            </p>
            {audit.mapsDiagnosis && audit.mapsDiagnosis.reasons.length > 0 && (
              <div className='mt-3 rounded-lg bg-slate-50 p-3'>
                <p className='text-xs font-semibold uppercase text-slate-500'>{audit.mapsDiagnosis.visible ? "Warum nicht weiter oben" : "Warum nicht sichtbar"}</p>
                <ul className='mt-1 space-y-1.5 text-sm'>
                  {audit.mapsDiagnosis.reasons.map((reason) => (
                    <li key={reason.text} className={`rounded border px-2 py-1 ${SEO_PRIORITY_STYLES[reason.severity]}`}>
                      <span className='font-semibold'>{reason.factor}:</span> {reason.text}
                    </li>
                  ))}
                </ul>
                {audit.mapsDiagnosis.actions.length > 0 && (
                  <>
                    <p className='mt-3 text-xs font-semibold uppercase text-slate-500'>Was hilft</p>
                    <ul className='mt-1 list-disc space-y-1 pl-5 text-sm text-slate-700'>
                      {audit.mapsDiagnosis.actions.map((action) => <li key={action}>{action}</li>)}
                    </ul>
                  </>
                )}
              </div>
            )}
            {!audit.mapsDiagnosis && <p className='mt-1 text-xs text-amber-700'>Ältere Analyse – für die Ursachen bitte neu analysieren.</p>}
            <ul className='mt-2 space-y-1 text-sm'>
              {audit.maps.slice(0, 6).map((entry) => (
                <li key={`${entry.rank}-${entry.title}`} className={entry.isOwn ? "font-semibold text-emerald-800" : ""}>
                  #{entry.rank} {entry.title} · {entry.rating ?? "–"}★ ({entry.reviews})
                  <span className='font-normal text-slate-500'>
                    {entry.category && ` · ${entry.category}`}
                    {entry.city && ` · ${entry.city}`}
                    {typeof entry.photos === "number" && ` · ${entry.photos} Fotos`}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        )}
        {report.localSeo.length > 0 && !audit.competitorAnalysis && (
          <Card title='Local-SEO-Maßnahmen'>
            <ul className='list-disc space-y-1 pl-5 text-sm text-slate-700'>
              {report.localSeo.map((tip) => <li key={tip}>{tip}</li>)}
            </ul>
          </Card>
        )}
      </div>
    </div>
  );
}
