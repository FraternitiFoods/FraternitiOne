import { breakupText, type Breakup } from "./breakup";
import { dayNotes, dayStatus, escapeHtml, htmlTable, niceDate, type DayTextInput } from "./format";
import { wording, type AttGroup } from "./groups";

/** Pure text builder for the daily owner email. Simple English on purpose. No DB, no server-only, so it is unit-tested. */

export type SummaryRow = DayTextInput & { userName: string; siteName: string; inClock: string; outClock: string; workedText: string; breakup?: Breakup | null };
export type SummaryNotYet = { name: string; sites: readonly string[] };

export function buildSummary(params: { group?: AttGroup; onLeave?: readonly { name: string; leave: string }[]; dateKey: string; rows: readonly SummaryRow[]; notYet: readonly SummaryNotYet[]; offDay: boolean; pendingReview: number; reviewUrl: string }): { subject: string; text: string; html: string } {
  const { dateKey, rows, offDay, pendingReview, reviewUrl } = params;
  const group = params.group ?? "SITE";
  const t = (s: string) => wording(group, s);
  const onLeave = offDay ? [] : (params.onLeave ?? []);
  const missing = offDay ? [] : params.notYet;
  const when = niceDate(dateKey);
  const stillIn = rows.filter((r) => r.status === "OPEN").length;
  const late = rows.filter((r) => r.late).length;

  const subject = `${t("Site")} attendance ${when}: ${rows.length} came${offDay ? " (Sunday/holiday)" : `, ${missing.length} did not come`}`;
  const counts = [`${rows.length} came`, ...(offDay ? [] : [`${missing.length} did not come`]), ...(onLeave.length ? [`${onLeave.length} on leave`] : []), `${late} came late`, `${stillIn} not checked out yet`].join(", ") + ".";
  const offNote = offDay ? "Today was a Sunday or holiday, so nobody is counted as absent." : "";

  const outText = (r: SummaryRow) => r.outClock || (r.status === "OPEN" ? "Not yet" : "Did not check out");
  const noteText = (r: SummaryRow) => {
    const status = dayStatus(r, group);
    return [status === "Needs checking" || status === "Rejected" ? status : "", dayNotes(r, group)].filter(Boolean).join(": ");
  };
  const missingLines = missing.map((m) => `${m.name}${m.sites.length ? ` (${m.sites.join(", ")})` : ""}`);
  const reviewLine = pendingReview > 0 ? `${pendingReview} ${pendingReview === 1 ? "day is" : "days are"} waiting for your review` : "";

  const text = [
    `${t("Site")} attendance, ${when}`,
    "",
    counts,
    ...(offNote ? [offNote] : []),
    ...(rows.length ? ["", "Who came:"] : []),
    ...rows.map((r) => `- ${r.userName} (${r.siteName}): in ${r.inClock || "-"}, out ${outText(r)}${r.workedText ? `, worked ${r.workedText}` : ""}${r.breakup ? ` (${breakupText(r.breakup)})` : ""}${noteText(r) ? `. ${noteText(r)}` : ""}`),
    ...(missingLines.length ? ["", "Did not come:", ...missingLines.map((l) => `- ${l}`)] : []),
    ...(onLeave.length ? ["", "On leave:", ...onLeave.map((l) => `- ${l.name}: ${l.leave}`)] : []),
    ...(reviewLine ? ["", `${reviewLine}: ${reviewUrl}`] : []),
  ].join("\n");

  const html = [
    `<p style="font-size:16px;"><b>${t("Site")} attendance, ${escapeHtml(when)}</b></p>`,
    `<p>${escapeHtml(counts)}</p>`,
    offNote ? `<p>${escapeHtml(offNote)}</p>` : "",
    rows.length ? htmlTable(["Name", t("Site"), "In", "Out", "Worked", "Where", "Note"], rows.map((r) => [r.userName, r.siteName, r.inClock || "-", outText(r), r.workedText || "-", breakupText(r.breakup) || "-", noteText(r)])) : "",
    missingLines.length ? `<p><b>Did not come:</b></p><ul>${missingLines.map((l) => `<li>${escapeHtml(l)}</li>`).join("")}</ul>` : "",
    onLeave.length ? `<p><b>On leave:</b></p><ul>${onLeave.map((l) => `<li>${escapeHtml(`${l.name}: ${l.leave}`)}</li>`).join("")}</ul>` : "",
    reviewLine ? `<p>${escapeHtml(reviewLine)}. <a href="${escapeHtml(reviewUrl)}">Open review</a></p>` : "",
  ].join("");

  return { subject, text, html };
}
