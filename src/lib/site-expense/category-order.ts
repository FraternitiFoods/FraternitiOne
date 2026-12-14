const collator = new Intl.Collator("en", { numeric: true });

/**
 * Group names start with a number ("2. Interior Work", "10. Advances ..."). A database `ORDER BY "groupName"`
 * is plain text order and puts "10." before "2.", so sort here instead: groups in number order, then each
 * group's own `sortOrder`.
 */
export function compareCategories(a: { groupName: string; sortOrder?: number; name?: string }, b: { groupName: string; sortOrder?: number; name?: string }): number {
  return collator.compare(a.groupName, b.groupName) || (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || collator.compare(a.name ?? "", b.name ?? "");
}
