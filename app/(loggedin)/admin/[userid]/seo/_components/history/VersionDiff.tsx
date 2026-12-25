import type { VersionComparison } from "@/types/seo/SeoHistory";
import { button } from "./historyUi";

const KIND = { added: "Neuer Abschnitt", removed: "Entfernter Abschnitt", changed: "Überarbeiteter Abschnitt" } as const;

/** Lesbarer Vergleich zweier Stände. */
export default function VersionDiff({ comparison, onClose }: { comparison: VersionComparison; onClose: () => void }) {
  const { diff } = comparison;
  const sections = diff.sections.filter((section) => section.kind !== "same");
  return (
    <section aria-label='Vergleich' className='space-y-3 rounded-lg border border-blue-200 bg-blue-50/40 p-3'>
      <div className='flex flex-wrap items-start justify-between gap-2'>
        <p className='font-semibold text-slate-900'>{comparison.fromLabel} → {comparison.toLabel}</p>
        <button type='button' onClick={onClose} className={button}>Schließen</button>
      </div>
      <p className='text-xs text-slate-600'>Wörter: {diff.wordsBefore} → {diff.wordsAfter}</p>
      {!diff.fields.length && !sections.length && <p>Kein sichtbarer Unterschied.</p>}
      {diff.fields.map((field) => (
        <div key={field.label}>
          <p className='font-medium'>{field.label}</p>
          <p className='break-words rounded bg-red-50 px-2 py-1 text-red-900'>Vorher: {field.before || "(leer)"}</p>
          <p className='mt-1 break-words rounded bg-emerald-50 px-2 py-1 text-emerald-900'>Nachher: {field.after || "(leer)"}</p>
        </div>
      ))}
      {sections.map((section, index) => (
        <details key={index} className='rounded-md border border-slate-200 bg-white p-2'>
          <summary className='cursor-pointer'>
            <strong>{KIND[section.kind as keyof typeof KIND]}</strong>: {section.heading || section.type}
          </summary>
          <ul className='mt-2 space-y-1 text-xs'>
            {section.removedLines.map((line, position) => <li key={`r${position}`} className='break-words rounded bg-red-50 px-2 py-1 text-red-900'>− {line}</li>)}
            {section.addedLines.map((line, position) => <li key={`a${position}`} className='break-words rounded bg-emerald-50 px-2 py-1 text-emerald-900'>+ {line}</li>)}
          </ul>
        </details>
      ))}
    </section>
  );
}
