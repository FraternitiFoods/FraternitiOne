import { FALLBACK_CATEGORY, KEYWORD_RULES, type KeywordRule } from "./categories-seed";

/**
 * Keyword guess for MANUAL entries that came without a category (handoff 5.2).
 * Form entries keep the category the person chose; this is never applied to them.
 *
 *  1. A category whose name has 2+ words and at least 5 characters that the
 *     particulars START with ("Carpenter Material - 5000"); the longest name wins.
 *  2. Else the first rule (in file order) that matches: a keyword is a
 *     case-insensitive substring; "=x" means the whole text equals x; "!x" means
 *     the text must NOT contain x. A rule needs one positive match and no "!" hit.
 *  3. Else the fallback "Uncategorized".
 */
export function guessCategory(
  particulars: string,
  categoryNames: readonly string[],
  rules: readonly KeywordRule[] = KEYWORD_RULES,
  fallback: string = FALLBACK_CATEGORY
): string {
  const text = String(particulars ?? "").toLowerCase();
  const trimmed = text.trim();
  if (!trimmed) return fallback;

  let best: string | null = null;
  for (const name of categoryNames) {
    const n = name.trim().toLowerCase();
    if (n.length < 5 || !/\s/.test(n)) continue;
    if (trimmed.startsWith(n) && (best === null || n.length > best.length)) best = n;
  }
  if (best !== null) return categoryNames.find((c) => c.trim().toLowerCase() === best) ?? fallback;

  const known = new Set(categoryNames.map((c) => c.trim().toLowerCase()));
  for (const rule of rules) {
    if (!known.has(rule.category.toLowerCase())) continue;
    let positive = false;
    let blocked = false;
    for (const kw of rule.keywords) {
      if (kw.startsWith("!")) {
        if (text.includes(kw.slice(1).toLowerCase())) blocked = true;
      } else if (kw.startsWith("=")) {
        if (trimmed === kw.slice(1).toLowerCase()) positive = true;
      } else if (text.includes(kw.toLowerCase())) {
        positive = true;
      }
    }
    if (positive && !blocked) return rule.category;
  }
  return fallback;
}
