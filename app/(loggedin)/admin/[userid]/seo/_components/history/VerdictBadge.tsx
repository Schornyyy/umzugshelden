import type { Verdict, VerdictBasis } from "@/lib/seoChange";
import { VERDICT_LABELS } from "./historyUi";

const BASIS_TEXT = {
  platz: { gestiegen: "▲ Platz besser", gefallen: "▼ Platz schlechter" },
  anzeigen: { gestiegen: "▲ öfter gezeigt", gefallen: "▼ seltener gezeigt" },
  klickrate: { gestiegen: "▲ öfter angeklickt", gefallen: "▼ seltener angeklickt" },
} as const;

/** Urteil; `basis` sagt, ob Platz, Anzeigen oder Klickrate sich verändert haben. */
export default function VerdictBadge({ verdict, basis }: { verdict: Verdict; basis?: VerdictBasis | null }) {
  const label = VERDICT_LABELS[verdict];
  const text = basis && (verdict === "gestiegen" || verdict === "gefallen") ? BASIS_TEXT[basis][verdict] : label.text;
  return <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${label.tone}`}>{text}</span>;
}
