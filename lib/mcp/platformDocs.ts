/** Kurzdokumentation für Claude (MCP-Werkzeug platform_docs). */
export const PLATFORM_DOCS = `# Umzugshelden – Datenmodell und Abläufe

Regionaler Dienstleister (Sitz Drolshagen, Sauerland/Siegerland): Umzug (umzugsservice), Entrümpelung (entruempelung),
Anstricharbeiten (anstricharbeiten, kein Malerbetrieb), Möbelmontage (moebel-service), Seniorenumzug (senior-umzug).
Website: https://www.umzugshelden.io (Next.js, Daten in Firestore). Alle Inhalte gehören zum Owner NEXT_PUBLIC_OWNERID.
Das Firebase-Projekt wird mit anderen Plattformen geteilt – Claude sieht nur Sammlungen von Umzugshelden.

## Seiten und Pagebuilder
- Stadtseite /stadt/<ort> → cityLandingPages/{ownerId_ort}; Vorlage cityLandingTemplates.
- Leistungsseite /stadt/<ort>/<leistung> → cityServicePages/{id}: cityName, citySlug, serviceKey, inheritTemplate, blocks[], seo{title,description}, published.
  inheritTemplate=true → Inhalte kommen aus cityServiceTemplates/{ownerId_leistung}; eigene blocks gelten nur mit inheritTemplate=false.
- Blöcke (blocks / serviceBlocks): {id, type, enabled, heading, text, items/cards/steps/paragraphs …}. Gesperrte Typen (nicht inhaltlich ändern):
  contact, nearbyCities, otherServices, serviceCards, localArea, testimonials, logoCloud, team.
- Ratgeber /blog/<kategorie>/<unterkategorie>/<slug> → blogPages_umzugshelden: path (kann Umlaute enthalten), slug, title, meta_description,
  serviceBlocks[], leadCta{heading,text,buttonLabel,…}, published. Unterkategorien: blogSubcategories_umzugshelden.
- SEO-Landingpages /landingpage/<leistung>/<ort> → seoLandingPages_umzugshelden (blocks, metaTitle, metaDescription).
- Projekte/Referenzen → projects_umzugshelden, references_umzugshelden.
- Nach Änderungen an öffentlichen Seiten: revalidate_pages mit dem Pfad aufrufen.

## Anfragen und CRM
- requests_umzugshelden: Kundenanfragen (createdAt ms, Kontakt, Leistung, Adressen, Status).
- crm_customers_umzugshelden, crm_invoices_umzugshelden, crm_handover_protocols_umzugshelden, offer_calculators_umzugshelden.
- applications_umzugshelden / jobs_umzugshelden: Bewerbungen und Stellen.
- b2b_leads_umzugshelden, b2b_email_activities_umzugshelden: B2B-Akquise.

## SEO-Center
- seoCenterPages/{id}: path, url, pageType (home|static|blog|stadt|stadt-service|seo-landing|projekt), keyword, keywordSource
  (rule|ai|manual|autopilot), editable, inSitemap, score, rank, rankHistory, openIssues, lastAuditId, gsc{clicks,impressions,ctr,position}.
- seoCenterAudits/{id}: Analyse einer Seite (Top-5-Wettbewerber, Sistrix-ähnlicher Bericht, Begriffe, Maps-Diagnose, rewrite).
- seoCenterRewrites/{auditId}: Backup vor KI-Umbau (seo_undo_rewrite stellt es wieder her).
- seoCenterRuns/{ownerId}: laufende Analyse/Umsetzung (queue, cursor, progress, stats, results).
- seoCenterSite/{ownerId}: Gesamtanalyse; seoCenterPerformance/{ownerId}: 30-Tage-Cache; seoCenterMapsProfile: eigenes Maps-Profil.
- seoAutopilot/{ownerId}: Autopilot (status, phase plan→cannibalization→optimize→content→summary→done, settings, plan, log, stats).

## SEO-Verlauf
Werkzeuge: seo_changes (Website/Seite/Zeitraum), seo_page_history, seo_events, seo_restore_version, seo_keyword_research (kostet Geld, ohne confirm nur Vorschau).
Zahlen (Platz, Klicks, Impressionen, Klickrate) stammen nur aus der Search Console; die DataForSEO-Position heißt „SERP-Test“.
- seoGsc_umzugshelden: Tageswerte je Seite und Suchanfrage (Archiv, ein Dokument je Monat und Seite).
- seoVersions_umzugshelden: jede Inhaltsänderung mit altem Stand. seoEvents_umzugshelden: Zeitleiste.
- seoSerp_umzugshelden: Top-5-Verlauf je Money Page. seoAnalysis_umzugshelden: tägliche Auswertung, Aufgaben.
- seoUsage_umzugshelden: DataForSEO-Verbrauch und Monatsbudget.
Inhalte nur über firestore_update/firestore_set/firestore_delete oder die SEO-Werkzeuge ändern – so entsteht automatisch eine Version.

## Blog-Pipeline
- blogGenerationWorkflows: Artikel in Arbeit (stage keyword→research→blueprint→sections→n8n→links→quality→completed/failed, autopilotRunId).
- blogGenerationProposals: fertige Vorschläge (status pending|accepted|rejected) – Freigabe im Admin unter Blog → Vorschläge.
- blogKeywordRegistry: vergebene Keywords (keine Doppelungen).

## Regeln
- Vor jeder Änderung den aktuellen Stand lesen; Änderungen klein halten. Jede Änderung ist mit undo_change umkehrbar.
- Keine erfundenen Fakten (Preise, Öffnungszeiten, Zertifikate, 24h-Service) in Inhalte schreiben.
- Zeitfelder der Plattform sind meist Millisekunden (Zahl), nicht Firestore-Timestamps.
`;
