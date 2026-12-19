import { ago } from "./tracking";
import { istClock } from "./rules";

export type GapRow = { name: string; mobile: string; siteName: string; lastPingAt: Date | null; checkInAt: Date | null; lastDistanceM: number | null };

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Plain, short email for the Admin list: who went silent, since when, and how far from the site they last were. */
export function buildGapEmail(rows: GapRow[], now: Date, gapMinutes: number): { subject: string; text: string; html: string } {
  const lines = rows.map((r) => {
    const last = r.lastPingAt ? `last seen ${istClock(r.lastPingAt)} (${ago(r.lastPingAt, now)})${r.lastDistanceM != null ? `, ${Math.round(r.lastDistanceM)} m from site` : ""}` : `no location received since check in at ${r.checkInAt ? istClock(r.checkInAt) : "?"}`;
    return { name: r.name, text: `${r.name}${r.mobile ? ` (${r.mobile})` : ""}, ${r.siteName}: ${last}` };
  });
  const subject = rows.length === 1 ? `Attendance: ${rows[0].name} has no location signal` : `Attendance: ${rows.length} supervisors have no location signal`;
  const intro = `No location signal for more than ${gapMinutes} minutes while checked in:`;
  const text = [intro, "", ...lines.map((l) => `- ${l.text}`), "", "Phone may be off, offline, GPS off, or the app was stopped. Open Attendance > Live Map to see the last known position."].join("\n");
  const html = `<p>${esc(intro)}</p><ul>${lines.map((l) => `<li>${esc(l.text)}</li>`).join("")}</ul><p>Phone may be off, offline, GPS off, or the app was stopped. Open Attendance &gt; Live Map to see the last known position.</p>`;
  return { subject, text, html };
}
