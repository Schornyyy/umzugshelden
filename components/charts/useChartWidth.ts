"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * Breite des Diagramm-Containers in Pixeln, damit die SVG-Zeichenfläche 1:1 gerendert wird
 * (Schrift bleibt gleich groß, egal wie breit die Karte ist). `fallback` gilt bis zur ersten Messung.
 */
export function useChartWidth<T extends HTMLElement>(fallback: number) {
  const [element, setElement] = useState<T | null>(null);
  const [width, setWidth] = useState(fallback);
  const ref = useCallback((node: T | null) => setElement(node), []);
  useEffect(() => {
    if (!element) return;
    const update = () => element.clientWidth > 0 && setWidth(Math.round(element.clientWidth));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return { ref, width };
}
