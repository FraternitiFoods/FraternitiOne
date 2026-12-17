/** Pure text builder for the nightly Admin summary email. No DB, no server-only, so it is unit-tested. */

export type SummaryRow = { userName: string; siteName: string; late: boolean; flags: readonly string[] };
export type SummaryNotYet = { name: string; sites: readonly string[] };

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** "2026-12-16" -> "16 Dec 2026". */
function niceDate(key: string): string {
  const d = new Date(`${key}T00:00:00.000Z`);
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
}

export function buildSummary(params: { dateKey: string; rows: readonly SummaryRow[]; notYet: readonly SummaryNotYet[]; offDay: boolean }): { subject: string; text: string; html: string } {
  const { dateKey, rows, notYet, offDay } = params;
  const flagged = rows.filter((r) => r.flags.length > 0);
  const late = rows.filter((r) => r.late).length;
  const missing = offDay ? [] : notYet;
  const allClear = flagged.length === 0 && missing.length === 0;
  const when = niceDate(dateKey);

  const subject = allClear
    ? `Attendance ${when}: sab theek (${rows.length} checked in)`
    : `Attendance ${when}: ${missing.length} not checked in, ${flagged.length} flagged`;

  const counts = `Checked in: ${rows.length} | Not checked in: ${missing.length} | Late: ${late} | Flagged: ${flagged.length}`;
  const missingLines = missing.map((m) => `${m.name}${m.sites.length ? ` (${m.sites.join(", ")})` : ""}`);
  const flaggedLines = flagged.map((r) => `${r.userName} (${r.siteName}): ${r.flags.join(", ")}`);
  const offNote = offDay ? "Sunday/holiday: not-checked-in list skipped." : "";

  const textParts = [`Attendance summary for ${when}`, "", counts];
  if (offNote) textParts.push(offNote);
  if (allClear) textParts.push("", "Sab theek hai. Koi flag nahi, sab ne check in kiya.");
  if (missingLines.length) textParts.push("", "Check in nahi kiya:", ...missingLines.map((l) => `- ${l}`));
  if (flaggedLines.length) textParts.push("", "Flagged:", ...flaggedLines.map((l) => `- ${l}`));

  const list = (items: string[]) => `<ul>${items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>`;
  const html = [
    `<p><b>Attendance summary for ${esc(when)}</b></p>`,
    `<p>${esc(counts)}</p>`,
    offNote ? `<p>${esc(offNote)}</p>` : "",
    allClear ? "<p>Sab theek hai. Koi flag nahi, sab ne check in kiya.</p>" : "",
    missingLines.length ? `<p><b>Check in nahi kiya:</b></p>${list(missingLines)}` : "",
    flaggedLines.length ? `<p><b>Flagged:</b></p>${list(flaggedLines)}` : "",
  ].join("");

  return { subject, text: textParts.join("\n"), html };
}
