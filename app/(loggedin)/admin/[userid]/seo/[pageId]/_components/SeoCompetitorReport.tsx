"use client";

import { scoreTone } from "@/lib/seoCenterLabels";
import type { SeoCenterAudit, SeoCompetitorProfile, SeoTermInsight } from "@/types/seo/SeoCenter";
import { Check, Minus, X } from "lucide-react";
import type { ReactNode } from "react";

const SUB_SCORES: Array<[keyof NonNullable<SeoCenterAudit["report"]["subScores"]>, string]> = [
  ["content", "Inhalt"],
  ["relevance", "Relevanz"],
  ["technical", "Technik"],
  ["local", "Lokal"],
  ["conversion", "Conversion"],
];

const TERM_STYLES: Record<SeoTermInsight["status"], string> = {
  fehlt: "bg-red-50 text-red-800",
  "zu wenig": "bg-amber-50 text-amber-800",
  ok: "bg-emerald-50 text-emerald-800",
  "zu viel": "bg-violet-50 text-violet-800",
};

function Card({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <section className='rounded-xl border border-slate-200 bg-white p-5'>
      <h3 className='font-semibold text-slate-950'>{title}</h3>
      {subtitle && <p className='mt-0.5 text-xs text-slate-500'>{subtitle}</p>}
      <div className='mt-3'>{children}</div>
    </section>
  );
}

function YesNo({ value }: { value: boolean }) {
  return value ? <Check className='mx-auto h-4 w-4 text-emerald-600' aria-label='ja' /> : <X className='mx-auto h-4 w-4 text-slate-300' aria-label='nein' />;
}

/** Teil-Scores als Balken – ein Wert je Zeile, Beschriftung im Textton. */
function ScoreOverview({ audit }: { audit: SeoCenterAudit }) {
  const { subScores, score } = audit.report;
  if (!subScores) return null;
  return (
    <Card title='Optimierungs-Score' subtitle='Bewertung unserer Seite im Vergleich zu den Top 5'>
      <div className='flex flex-wrap items-center gap-6'>
        <div className='text-center'>
          <p className={`text-4xl font-bold ${scoreTone(score)}`}>{score}</p>
          <p className='text-xs text-slate-500'>von 100</p>
        </div>
        <dl className='min-w-[240px] flex-1 space-y-2'>
          {SUB_SCORES.map(([key, label]) => (
            <div key={key} className='grid grid-cols-[90px_1fr_32px] items-center gap-3 text-sm'>
              <dt className='text-slate-600'>{label}</dt>
              <div className='h-2 rounded-full bg-slate-100'>
                <div className='h-2 rounded-full bg-blue-600' style={{ width: `${subScores[key]}%` }} />
              </div>
              <dd className='text-right font-semibold text-slate-900'>{subScores[key]}</dd>
            </div>
          ))}
        </dl>
      </div>
    </Card>
  );
}

/** Kennzahl als Zahl (Ø-Spalte) oder Ja/Nein (Anteil der Top-Seiten). */
type Row =
  | { label: string; number: (profile: SeoCompetitorProfile) => number; format?: (value: number) => string }
  | { label: string; flag: (profile: SeoCompetitorProfile) => boolean };

const ROWS: Row[] = [
  { label: "Wörter (Hauptinhalt)", number: (profile) => profile.wordCount },
  { label: "H2-Abschnitte", number: (profile) => profile.h2Count },
  { label: "Bilder", number: (profile) => profile.images },
  { label: "Interne Links", number: (profile) => profile.internalLinks },
  { label: "Keyword im Title", flag: (profile) => profile.features.keywordInTitle },
  { label: "Keyword in H1", flag: (profile) => profile.features.keywordInH1 },
  { label: "Keyword in URL", flag: (profile) => profile.features.keywordInUrl },
  { label: "Keyword-Dichte / 100 W.", number: (profile) => profile.features.keywordDensity },
  { label: "Ø Wörter je Satz", number: (profile) => profile.features.avgSentenceWords },
  { label: "FAQ", flag: (profile) => profile.features.faq },
  { label: "Preisangaben", flag: (profile) => profile.features.pricing },
  { label: "Bewertungen", flag: (profile) => profile.features.reviews },
  { label: "Tabellen", number: (profile) => profile.features.tables },
  { label: "Listen", number: (profile) => profile.features.lists },
  { label: "Videos", number: (profile) => profile.features.videos },
  { label: "Telefon-Links", number: (profile) => profile.features.phoneLinks },
  { label: "Formular", flag: (profile) => profile.features.forms > 0 },
  { label: "Strukturierte Daten", number: (profile) => profile.schemaTypes.length },
  { label: "Technik-Score", number: (profile) => profile.technicalScore },
];

const formatNumber = (value: number) => value.toLocaleString("de-DE", { maximumFractionDigits: 1 });

function cell(row: Row, profile: SeoCompetitorProfile): ReactNode {
  return "flag" in row ? <YesNo value={row.flag(profile)} /> : formatNumber(row.number(profile));
}

/** Wir gegen jede einzelne Top-Seite – wie die Wettbewerbsansicht in SEO-Tools. */
function ComparisonTable({ audit }: { audit: SeoCenterAudit }) {
  const analysis = audit.competitorAnalysis!;
  const { own, competitors } = analysis;
  if (!competitors.length) return <p className='text-sm text-slate-500'>Keine Konkurrenzseite konnte geladen werden.</p>;
  return (
    <div className='overflow-x-auto'>
      <table className='w-full min-w-[760px] text-sm'>
        <thead className='text-xs text-slate-500'>
          <tr>
            <th className='py-2 pr-3 text-left font-semibold uppercase'>Kennzahl</th>
            <th className='bg-emerald-50 px-2 py-2 text-center font-semibold text-emerald-800'>Wir</th>
            {competitors.map((profile) => (
              <th key={profile.url} className='px-2 py-2 text-center font-medium'>
                <a href={profile.url} target='_blank' rel='noreferrer' className='hover:underline' title={profile.title}>
                  #{profile.rank} {profile.domain.length > 18 ? `${profile.domain.slice(0, 17)}…` : profile.domain}
                </a>
              </th>
            ))}
            <th className='px-2 py-2 text-center font-semibold uppercase'>Ø Top {competitors.length}</th>
          </tr>
        </thead>
        <tbody className='divide-y divide-slate-100'>
          <tr>
            <td className='py-1.5 pr-3 text-slate-700'>Position</td>
            <td className='bg-emerald-50/50 px-2 py-1.5 text-center font-semibold text-slate-900'>{audit.ownRank ? `#${audit.ownRank}` : "nicht Top 10"}</td>
            {competitors.map((profile) => <td key={profile.url} className='px-2 py-1.5 text-center text-slate-700'>#{profile.rank}</td>)}
            <td />
          </tr>
          {ROWS.map((row) => {
            const summary =
              "flag" in row
                ? `${competitors.filter(row.flag).length}/${competitors.length}`
                : formatNumber(competitors.reduce((sum, profile) => sum + row.number(profile), 0) / competitors.length);
            const behind =
              own &&
              ("flag" in row
                ? !row.flag(own) && competitors.filter(row.flag).length > competitors.length / 2
                : row.number(own) < (competitors.reduce((sum, profile) => sum + row.number(profile), 0) / competitors.length) * 0.8);
            return (
              <tr key={row.label}>
                <td className='py-1.5 pr-3 text-slate-700'>{row.label}</td>
                <td className={`bg-emerald-50/50 px-2 py-1.5 text-center font-semibold ${behind ? "text-amber-700" : "text-slate-900"}`}>{own ? cell(row, own) : "–"}</td>
                {competitors.map((profile) => <td key={profile.url} className='px-2 py-1.5 text-center text-slate-700'>{cell(row, profile)}</td>)}
                <td className='px-2 py-1.5 text-center text-slate-600'>{summary}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className='mt-2 text-xs text-slate-500'>Orange: wir liegen mehr als 20 % unter dem Durchschnitt bzw. es fehlt etwas, das die Mehrheit der Top-Seiten hat.</p>
    </div>
  );
}

function TermTable({ terms, total }: { terms: SeoTermInsight[]; total: number }) {
  if (!terms.length) return <p className='text-sm text-slate-500'>Zu wenig Konkurrenztext für eine Termanalyse.</p>;
  return (
    <div className='max-h-[420px] overflow-auto'>
      <table className='w-full text-sm'>
        <thead className='sticky top-0 bg-white text-xs uppercase text-slate-500'>
          <tr>
            <th className='py-1.5 text-left'>Begriff</th>
            <th className='py-1.5 text-center'>Top-Seiten</th>
            <th className='py-1.5 text-right'>WDF Konkurrenz</th>
            <th className='py-1.5 text-right'>WDF wir</th>
            <th className='py-1.5 text-right'>Status</th>
          </tr>
        </thead>
        <tbody className='divide-y divide-slate-100'>
          {terms.map((term) => (
            <tr key={term.term}>
              <td className='py-1.5 font-medium text-slate-900'>{term.term}</td>
              <td className='py-1.5 text-center text-slate-600'>{term.coverage}/{total}</td>
              <td className='py-1.5 text-right text-slate-600'>{term.competitorWeight.toFixed(2)}</td>
              <td className='py-1.5 text-right text-slate-900'>{term.ownWeight ? term.ownWeight.toFixed(2) : <Minus className='ml-auto h-3 w-3 text-slate-300' />}</td>
              <td className='py-1.5 text-right'><span className={`rounded px-1.5 py-0.5 text-xs font-medium ${TERM_STYLES[term.status]}`}>{term.status}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Sistrix-ähnlicher Wettbewerbsbericht: Scores, Vergleich, Terme, Themen, Konkurrenz-Stärken. */
export default function SeoCompetitorReport({ audit }: { audit: SeoCenterAudit }) {
  const { report, competitorAnalysis } = audit;
  if (!competitorAnalysis) return null;
  const missingTopics = (report.topicCoverage ?? []).filter((topic) => !topic.covered);
  return (
    <div className='space-y-4'>
      <ScoreOverview audit={audit} />

      <Card title={`Wettbewerbsvergleich: Top ${competitorAnalysis.competitors.length} für „${audit.keyword}“`} subtitle={`Aus Sicht von ${audit.locationName} · vollständig ausgelesen und ausgewertet`}>
        <ComparisonTable audit={audit} />
        {competitorAnalysis.skipped && competitorAnalysis.skipped.length > 0 && (
          <details className='mt-3 text-xs text-slate-500'>
            <summary className='cursor-pointer'>{competitorAnalysis.skipped.length} weitere Top-10-Treffer nicht ausgewertet</summary>
            <ul className='mt-1 space-y-0.5 pl-4'>
              {competitorAnalysis.skipped.map((entry) => <li key={entry.rank}>#{entry.rank} {entry.domain} – {entry.reason}</li>)}
            </ul>
          </details>
        )}
      </Card>

      {report.competitorInsights && report.competitorInsights.length > 0 && (
        <Card title='Was die Konkurrenz besser macht'>
          <div className='grid gap-3 md:grid-cols-2 xl:grid-cols-3'>
            {report.competitorInsights.map((insight) => (
              <div key={insight.domain} className='rounded-lg border border-slate-200 p-3'>
                <p className='text-sm font-semibold text-slate-900'>{insight.rank ? `#${insight.rank} ` : ""}{insight.domain}</p>
                <ul className='mt-2 list-disc space-y-1 pl-4 text-sm text-slate-700'>
                  {insight.strengths.map((strength) => <li key={strength}>{strength}</li>)}
                </ul>
              </div>
            ))}
          </div>
          {report.ourStrengths && report.ourStrengths.length > 0 && (
            <div className='mt-4 rounded-lg bg-emerald-50 p-3'>
              <p className='text-sm font-semibold text-emerald-900'>Das machen wir bereits besser</p>
              <ul className='mt-1 list-disc space-y-0.5 pl-4 text-sm text-emerald-900'>
                {report.ourStrengths.map((strength) => <li key={strength}>{strength}</li>)}
              </ul>
            </div>
          )}
        </Card>
      )}

      <div className='grid grid-cols-1 gap-4 lg:grid-cols-2'>
        <Card title='Termanalyse (WDF)' subtitle='Begriffe, die die Mehrheit der Top-Seiten verwendet – und wie stark wir sie nutzen'>
          <TermTable terms={competitorAnalysis.terms} total={competitorAnalysis.competitors.length} />
        </Card>
        <Card title='Themenabdeckung' subtitle={`${missingTopics.length} Themen der Top-Seiten fehlen uns`}>
          <ul className='space-y-1.5 text-sm'>
            {(report.topicCoverage ?? []).map((topic) => (
              <li key={topic.topic} className='flex items-start gap-2'>
                {topic.covered ? <Check className='mt-0.5 h-4 w-4 shrink-0 text-emerald-600' aria-label='abgedeckt' /> : <X className='mt-0.5 h-4 w-4 shrink-0 text-red-600' aria-label='fehlt' />}
                <span>
                  <span className='font-medium text-slate-900'>{topic.topic}</span>
                  <span className='text-slate-500'> · {topic.competitors} von {competitorAnalysis.competitors.length} Top-Seiten</span>
                  {topic.note && <span className='block text-xs text-slate-500'>{topic.note}</span>}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
