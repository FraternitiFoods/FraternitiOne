/**
 * Matching a site name typed or dropdown-chosen in a Google Form to a site on
 * the website. Forms whose dropdown is synced from the website (Site form,
 * Office form) give exact names; the Vendor / Contractor and Petty Cash forms
 * are matched loosely like the sheet did (spaces, "-" and "." ignored; a partial
 * match counts only when both names are 4+ characters and exactly one site fits).
 */

/** "T- Ashok vihar" -> "tashokvihar". */
export function siteKey(text: unknown): string {
  return String(text ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

export type SiteMatch<T> =
  | { kind: "match"; site: T }
  | { kind: "none" }
  | { kind: "ambiguous"; sites: T[] };

export function matchSite<T extends { name: string }>(
  raw: unknown,
  sites: readonly T[],
  opts: { loose: boolean }
): SiteMatch<T> {
  const want = siteKey(raw);
  if (!want) return { kind: "none" };
  const exact = sites.filter((s) => siteKey(s.name) === want);
  if (exact.length === 1) return { kind: "match", site: exact[0] };
  if (exact.length > 1) return { kind: "ambiguous", sites: exact };
  if (!opts.loose) return { kind: "none" };
  const hits = sites.filter((s) => {
    const k = siteKey(s.name);
    return k.length >= 4 && want.length >= 4 && (k.includes(want) || want.includes(k));
  });
  if (hits.length === 1) return { kind: "match", site: hits[0] };
  if (hits.length > 1) return { kind: "ambiguous", sites: hits };
  return { kind: "none" };
}

/** Handoff 5.1 site name rules. Returns an error message, or null when fine. */
export function validateSiteName(raw: unknown): string | null {
  const name = String(raw ?? "").trim();
  if (!name) return "Site ka naam likho.";
  if (name.length > 90) return "Site ka naam 90 akshar se chhota rakho.";
  if (/[\[\]:*?/\\]/.test(name)) return "Naam me ye nahi chalenge:  [ ] : * ? / \\";
  return null;
}

/** The case-insensitive uniqueness key stored in SiteExpSite.nameKey. */
export function siteNameKey(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}
