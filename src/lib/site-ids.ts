/**
 * Outlet / category / vendor ID rules, ported from the sheet's IDs.js (the
 * behaviour spec). Pure functions only — no DB — so the rules are unit-tested
 * and the importer, the create-site action and the add-vendor/add-category
 * actions all share one implementation. The DB-backed allocation (counters
 * that never go backwards, collision checks) lives in `rm-ids.ts`.
 *
 * IDs never change after creation and are never reused.
 */

export const DEFAULT_BRANDS = ["TULSI", "BLINKK", "BLINK", "PAVITRA", "MADURAI"] as const;
export const DEFAULT_BRAND = "TULSI";

/** Fixed codes for the categories that existed in the sheet (IDs.js CAT_CODES). Key = vKey(category name). */
export const CATEGORY_CODE_BY_KEY: Record<string, string> = {
  uniforms: "UNI",
  probes: "PRB",
  "pos printers": "POS",
  "kitchen smallware": "KSW",
  glassware: "GLS",
  dewnow: "DEW",
  "foh bar": "FOH",
  cutleries: "CUT",
  "ceramic studio": "CER",
  "ffpl x global": "FFG",
  decor: "DEC",
  planters: "PLN",
  lighting: "LGT",
  furniture: "FUR",
  "wallpaper decor": "WPD",
  "photo frames": "PHF",
  equipments: "EQP",
  gas: "GAS",
  ducting: "DCT",
  tiles: "TIL",
  ac: "ACN",
  plywood: "PLY",
};

/** Loose matching key: lower-case, "(...)" parts dropped, punctuation collapsed (sheet vKey_). */
export function vKey(value: string): string {
  return value
    .toLowerCase()
    .replace(/\(.*?\)/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Upper-case, non-alphanumerics collapsed to "-", no leading/trailing "-" (sheet cleanPart_). */
export function cleanPart(value: string): string {
  return value
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Splits a free site name into brand + location (sheet splitOutlet_): when the
 * first word is a known brand it is the brand and the rest is the location
 * (or MAIN when nothing is left); otherwise the brand is TULSI and the whole
 * name is the location.
 */
export function splitOutlet(
  name: string,
  brands: readonly string[] = DEFAULT_BRANDS
): { brand: string; location: string } {
  const words = name
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
  if (words.length && brands.includes(words[0])) {
    return { brand: words[0], location: words.slice(1).join(" ") || "MAIN" };
  }
  return { brand: DEFAULT_BRAND, location: words.join(" ") };
}

/** BRAND-LOCATION in full (no short code). A collision with `used` appends -2, -3, ... */
export function buildOutletId(brand: string, location: string, used: ReadonlySet<string>): string {
  const base = [brand, location].map(cleanPart).filter(Boolean).join("-");
  if (!base) throw new Error("Outlet ID needs a brand or a location.");
  let id = base;
  let i = 2;
  while (used.has(id)) id = `${base}-${i++}`;
  return id;
}

/**
 * Three-letter category code (sheet makeCatCode_): the sheet's fixed code when
 * the name is one of the original categories and the code is free, otherwise a
 * generated one that is not in `used`.
 */
export function makeCategoryCode(name: string, used: ReadonlySet<string>): string {
  const key = vKey(name);
  const fixed = CATEGORY_CODE_BY_KEY[key];
  if (fixed && !used.has(fixed)) return fixed;

  const words = key
    .toUpperCase()
    .split(" ")
    .filter((w) => w && w !== "X" && w !== "AND");
  const s = words.join("") || "CAT";
  const cands: string[] = [];
  if (words.length > 1) cands.push((words.map((w) => w[0]).join("") + words[0].slice(1)).slice(0, 3));
  cands.push(s.slice(0, 3));
  const pool = (s.slice(1).replace(/[AEIOU]/g, "") + s.slice(1)).split("");
  for (let i = 0; i < pool.length; i++) {
    for (let j = i + 1; j < pool.length; j++) cands.push(s[0] + pool[i] + pool[j]);
  }
  for (const cand of cands) if (cand.length === 3 && !used.has(cand)) return cand;
  let k = 2;
  while (used.has(s.slice(0, 2) + k)) k++;
  return s.slice(0, 2) + k;
}

/** V001, V002, ... */
export function formatVendorCode(n: number): string {
  return `V${String(n).padStart(3, "0")}`;
}

/** GLS-01 (one per category a vendor serves). */
export function formatCategoryVendorCode(categoryCode: string, n: number): string {
  return `${categoryCode}-${String(n).padStart(2, "0")}`;
}

/** The number out of a V### code, or null. */
export function parseVendorCodeNumber(code: string | null | undefined): number | null {
  const m = /^V(\d+)$/i.exec((code ?? "").trim());
  return m ? Number(m[1]) : null;
}

/** [categoryCode, n] out of a CAT-NN code, or null. */
export function parseCategoryVendorCode(code: string | null | undefined): [string, number] | null {
  const m = /^([A-Z0-9]+)-(\d+)$/.exec((code ?? "").trim().toUpperCase());
  return m ? [m[1], Number(m[2])] : null;
}

/** TULSI-AYODHYA-GLS-01 — unique per outlet + category vendor. */
export function buildUniqueId(outletId: string, categoryVendorCode: string): string {
  return `${outletId}-${categoryVendorCode}`;
}
