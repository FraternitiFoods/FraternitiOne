/** Letter dates are stored as DATE columns and travel as "YYYY-MM-DD" strings. */
export function isoToDate(iso: string): Date {
  return new Date(`${iso}T00:00:00.000Z`);
}

export function dateToIso(date: Date): string {
  return date.toISOString().slice(0, 10);
}
