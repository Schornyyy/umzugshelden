import { SEO_PRIORITY_STYLES } from "@/lib/seoCenterLabels";
import type { SeoIndexStatus, SeoPageDiagnosis } from "@/types/seo/SeoCenter";
import { AlertTriangle } from "lucide-react";

const date = (time: number | null) => (time === null ? "nie" : new Date(time).toLocaleDateString("de-DE"));

function IndexFacts({ index }: { index: SeoIndexStatus }) {
  const facts: Array<[string, string]> = [
    ["Im Google-Index", index.indexed ? "Ja" : `Nein – ${index.coverage}`],
    ["Letzter Google-Besuch", date(index.lastCrawlAt)],
    ["Inhalt geändert", index.contentUpdatedAt === null ? "–" : date(index.contentUpdatedAt)],
  ];
  return (
    <dl className='mt-3 flex flex-wrap gap-x-8 gap-y-2 text-sm'>
      {facts.map(([label, value]) => (
        <div key={label}>
          <dt className='text-xs text-slate-500'>{label}</dt>
          <dd className={`font-semibold ${label === "Im Google-Index" && !index.indexed ? "text-red-700" : "text-slate-900"}`}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Was an der Seite schlecht ist und was zu tun ist – belegt aus Google-Index, Search Console, Top 5 und Maps. */
export default function SeoDiagnosisPanel({ diagnosis }: { diagnosis: SeoPageDiagnosis }) {
  return (
    <section className='rounded-xl border border-slate-200 bg-white p-5'>
      <h2 className='font-semibold text-slate-950'>Was an dieser Seite schlecht ist</h2>
      <p className='mt-1 text-xs text-slate-500'>Platzierung und Anfragen aus der Search Console, Vergleich mit den Top 5 der Google-Suche. Das Wichtigste steht oben.</p>
      {diagnosis.index && <IndexFacts index={diagnosis.index} />}
      {diagnosis.rewriteBlockedReason && (
        <p className='mt-4 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900'>
          <AlertTriangle className='mt-0.5 h-4 w-4 shrink-0' aria-hidden />
          <span><strong>Jetzt nicht umbauen:</strong> {diagnosis.rewriteBlockedReason}. Zuerst in der Search Console „Indexierung beantragen“.</span>
        </p>
      )}
      {diagnosis.findings.length ? (
        <ol className='mt-4 space-y-2'>
          {diagnosis.findings.map((finding) => (
            <li key={finding.problem} className={`rounded-lg border p-3 text-sm ${SEO_PRIORITY_STYLES[finding.severity]}`}>
              <p className='text-xs font-semibold uppercase'>{finding.severity} · {finding.source}</p>
              <p className='mt-1 font-semibold'>{finding.problem}</p>
              <p className='mt-1'>{finding.evidence}</p>
              <p className='mt-1 font-medium'>→ {finding.fix}</p>
            </li>
          ))}
        </ol>
      ) : (
        <p className='mt-4 text-sm text-slate-600'>Keine belegbaren Schwächen gefunden.</p>
      )}
    </section>
  );
}
