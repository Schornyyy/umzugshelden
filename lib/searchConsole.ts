import "server-only";

import { getGoogleAccessToken, loadServiceAccount } from "@/lib/googleServiceAccount";

const SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";

/** Property in der Search Console (Domain-Property empfohlen). */
export function searchConsoleSiteUrl() {
  return process.env.GSC_SITE_URL?.trim() || "sc-domain:umzugshelden.io";
}

export type GscRow = { keys: string[]; clicks: number; impressions: number; ctr: number; position: number };

/** Verständliche Einrichtungshinweise statt roher API-Fehler. */
export class SearchConsoleSetupError extends Error {
  constructor(public readonly steps: string[], message: string) {
    super(message);
    this.name = "SearchConsoleSetupError";
  }
}

function setupError(status: number, message: string): Error {
  let email = "das Service-Konto";
  try {
    email = loadServiceAccount().client_email;
  } catch {
    // ohne Konto bleibt der allgemeine Hinweis
  }
  if (/has not been used|is disabled/iu.test(message)) {
    return new SearchConsoleSetupError(
      [
        "In der Google Cloud Console die „Google Search Console API“ für das Projekt des Service-Kontos aktivieren.",
        `Danach ${email} in der Search Console als Nutzer hinzufügen (Einstellungen → Nutzer und Berechtigungen, „Eingeschränkt“ genügt).`,
      ],
      "Die Search Console API ist noch nicht aktiviert.",
    );
  }
  if (status === 403) {
    return new SearchConsoleSetupError(
      [`In der Search Console unter Einstellungen → Nutzer und Berechtigungen ${email} als Nutzer der Property ${searchConsoleSiteUrl()} hinzufügen („Eingeschränkt“ genügt).`],
      "Das Service-Konto hat keinen Zugriff auf die Search-Console-Property.",
    );
  }
  return new Error(`Search Console: ${message}`);
}

export async function querySearchAnalytics(body: {
  startDate: string;
  endDate: string;
  dimensions: Array<"date" | "page" | "query">;
  rowLimit?: number;
  /** Für das Blättern durch große Ergebnisse (höchstens 25.000 Zeilen je Abfrage). */
  startRow?: number;
  pageEquals?: string;
}): Promise<GscRow[]> {
  const token = await getGoogleAccessToken(SCOPE);
  const response = await fetch(
    `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(searchConsoleSiteUrl())}/searchAnalytics/query`,
    {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({
        startDate: body.startDate,
        endDate: body.endDate,
        dimensions: body.dimensions,
        rowLimit: body.rowLimit ?? 1_000,
        startRow: body.startRow ?? 0,
        dataState: "all",
        ...(body.pageEquals
          ? { dimensionFilterGroups: [{ filters: [{ dimension: "page", operator: "equals", expression: body.pageEquals }] }] }
          : {}),
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(30_000),
    },
  );
  const json = (await response.json()) as { rows?: GscRow[]; error?: { message?: string } };
  if (!response.ok) throw setupError(response.status, json.error?.message ?? `HTTP ${response.status}`);
  return json.rows ?? [];
}

export type UrlInspection = { verdict: string; coverageState: string; lastCrawlTime: string | null; googleCanonical: string | null };

/** URL-Prüfung: Ist die Seite im Google-Index, wann war Google zuletzt da? (max. 2.000 am Tag) */
export async function inspectUrl(url: string): Promise<UrlInspection> {
  const token = await getGoogleAccessToken(SCOPE);
  const response = await fetch("https://searchconsole.googleapis.com/v1/urlInspection/index:inspect", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ inspectionUrl: url, siteUrl: searchConsoleSiteUrl(), languageCode: "de" }),
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  const json = (await response.json()) as { inspectionResult?: { indexStatusResult?: Partial<UrlInspection> }; error?: { message?: string } };
  if (!response.ok) throw setupError(response.status, json.error?.message ?? `HTTP ${response.status}`);
  const result = json.inspectionResult?.indexStatusResult;
  return {
    verdict: result?.verdict ?? "VERDICT_UNSPECIFIED",
    coverageState: result?.coverageState ?? "unbekannt",
    lastCrawlTime: result?.lastCrawlTime ?? null,
    googleCanonical: result?.googleCanonical ?? null,
  };
}

export function isoDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

/** Zeitraum der letzten n Tage bis gestern (heutige Daten sind in der Search Console unvollständig). */
export function lastDays(days: number, endOffsetDays = 1) {
  const end = new Date(Date.now() - endOffsetDays * 86_400_000);
  const start = new Date(end.getTime() - (days - 1) * 86_400_000);
  return { startDate: isoDate(start), endDate: isoDate(end) };
}
