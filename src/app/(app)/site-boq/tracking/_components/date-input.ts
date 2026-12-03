/** yyyy-mm-dd for <input type="date"> from a date-only value stored at UTC midnight. (Plain module: called from a Server Component, so it can't live in a "use client" file.) */
export function dateInputValue(d: Date | null): string {
  return d ? d.toISOString().slice(0, 10) : "";
}
