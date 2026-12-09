/**
 * Google liefert Treffer nur noch als google.com/goto-Weiterleitung. Domain und
 * Pfad stehen verkürzt im Breadcrumb („https://www.x.de › pfad › …“).
 * `exact` ist nur dann wahr, wenn der Pfad vollständig und eindeutig rekonstruierbar ist.
 */
export function parseBreadcrumb(breadcrumb: string): { domain: string; url: string; exact: boolean } | null {
  const [origin, ...segments] = breadcrumb.split("›").map((part) => part.trim()).filter(Boolean);
  if (!origin || !/^https?:\/\//iu.test(origin)) return null;
  let base: URL;
  try {
    base = new URL(origin);
  } catch {
    return null;
  }
  const elided = segments.some((segment) => segment === "..." || segment === "…");
  const pathSegments = segments.filter((segment) => segment !== "..." && segment !== "…" && !/\s/u.test(segment));
  const exact = !elided && pathSegments.length === segments.length;
  return {
    domain: base.hostname.replace(/^www\./u, "").toLowerCase(),
    url: exact && pathSegments.length
      ? `${base.origin}/${pathSegments.map(encodeURIComponent).join("/")}`
      : base.origin,
    exact,
  };
}
