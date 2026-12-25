/**
 * Validierte Diagrammfarben (geprüft mit dem Palette-Validator: Farbfehlsichtigkeit, Abstand,
 * Kontrast). Kategorien immer in dieser Reihenfolge vergeben, nie zyklisch; Orange, Türkis, Gelb
 * und Rosa liegen unter 3:1 auf Weiß – Diagramme mit ihnen brauchen eine Tabellenansicht.
 */
export const SERIES_COLORS = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"] as const;

/** Geordnete Blautöne von hell nach dunkel (z. B. Platz 51+ … Platz 1–3). */
export const ORDINAL_BLUES = ["#84b9f3", "#519ced", "#257de0", "#1b64be", "#0e3d7e"] as const;

export const CHART_INK = { grid: "#e7e7e7", axis: "#c2c2c2", surface: "#ffffff" } as const;

/** Runde Obergrenze für eine Achse (1, 2, 2,5, 5 × 10ⁿ). */
export function niceMax(value: number) {
  if (value <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 2.5, 5, 10].find((factor) => factor * power >= value) ?? 10;
  return step * power;
}

/** Jede wievielte Beschriftung der x-Achse passt, ohne sich zu überlappen. */
export const labelStep = (count: number, innerWidth: number, labelWidth = 38) => Math.max(1, Math.ceil((count * labelWidth) / innerWidth));
