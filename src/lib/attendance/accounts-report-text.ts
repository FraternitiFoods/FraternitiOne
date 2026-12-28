import { buildCsv } from "@/lib/csv";
import type { MonthCode } from "./admin-rules";
import { dayNotes, dayStatus, escapeHtml, formatHours, htmlTable, niceDate, niceMonth, type DayTextInput } from "./format";

/**
 * Monthly report for Accounts: a summary table in the mail + a day-by-day CSV. Pure, unit-tested.
 * A day without a check out, still open, or waiting for review is NOT counted: it is listed under "Needs checking", so nobody
 * is paid for a day the Admin has not accepted.
 */
export type ReportDay = DayTextInput & { userId: string; dateKey: string; siteName: string; inClock: string; outClock: string; hoursWorked: number | null };
export type ReportPerson = { userId: string; name: string; sites: string; codes: readonly MonthCode[] };
export type ReportInput = { month: string; dateKeys: readonly string[]; people: readonly ReportPerson[]; days: readonly ReportDay[] };

type Judged = { label: string; counts: number; needsChecking: boolean };

function judge(d: ReportDay): Judged {
  const status = dayStatus(d);
  if (status === "Rejected") return { label: "Rejected", counts: 0, needsChecking: false };
  if (status !== "Done") return { label: status === "On site" ? "No check out" : status, counts: 0, needsChecking: true };
  if (d.dayType === "FULL") return { label: "Full day", counts: 1, needsChecking: false };
  if (d.dayType === "HALF") return { label: "Half day", counts: 0.5, needsChecking: false };
  return { label: d.dayType === "SHORT" ? "Short day" : "Absent", counts: 0, needsChecking: false };
}

const CSV_HEADERS = ["Date", "Supervisor", "Site", "In", "Out", "Hours", "Day", "Counts as", "Late", "Note"];
const SUMMARY_HEADERS = ["Name", "Site", "Present days", "Full", "Half", "Short", "Late", "Absent", "Needs checking", "Hours"];

export function buildAccountsReport(input: ReportInput): { subject: string; text: string; html: string; csv: string; filename: string } {
  const dayOf = new Map(input.days.map((d) => [`${d.userId}|${d.dateKey}`, d]));
  const summary: string[][] = [];
  const checking: string[] = [];
  const csvRows: (string | number)[][] = [];

  for (const p of input.people) {
    let present = 0, full = 0, half = 0, short = 0, late = 0, absent = 0, needs = 0, hours = 0, any = false;
    input.dateKeys.forEach((key, i) => {
      const d = dayOf.get(`${p.userId}|${key}`);
      if (!d) {
        if (p.codes[i] !== "A") return; // Sunday, holiday, before joining: nothing to report
        any = true;
        absent++;
        csvRows.push([key, p.name, p.sites, "", "", "", "Absent", 0, "", ""]);
        return;
      }
      any = true;
      const j = judge(d);
      present += j.counts;
      if (j.needsChecking) {
        needs++;
        checking.push(`${p.name}, ${niceDate(key)} (${d.siteName}): in ${d.inClock || "-"}, out ${d.outClock || "-"}. ${[j.label, dayNotes(d)].filter(Boolean).join(": ")}`);
      } else if (j.label === "Rejected" || j.label === "Absent") absent++;
      else {
        if (j.label === "Full day") full++;
        else if (j.label === "Half day") half++;
        else short++;
        if (d.late) late++;
        hours += d.hoursWorked ?? 0;
      }
      csvRows.push([key, p.name, d.siteName, d.inClock, d.outClock, d.hoursWorked ?? "", j.label, j.counts, d.late ? "Yes" : "", dayNotes(d)]);
    });
    if (any) summary.push([p.name, p.sites, String(present), String(full), String(half), String(short), String(late), String(absent), String(needs), formatHours(hours)]);
  }

  const when = niceMonth(input.month);
  const subject = `Site attendance report: ${when}`;
  const intro = summary.length ? `Site supervisor attendance for ${when}. The attached file has every day (opens in Excel).` : `No site supervisor attendance was recorded in ${when}.`;
  const rule = "Present days = full days + half days (0.5 each). Short days count as 0.";
  const checkTitle = "Needs checking (not counted in present days). Please ask the Admin before paying for these:";

  const text = [
    `Hello,`, "", intro,
    ...(summary.length ? ["", rule, "", ...summary.map((r) => `- ${r[0]} (${r[1]}): ` + SUMMARY_HEADERS.slice(2).map((h, i) => `${h} ${r[i + 2]}`).join(", "))] : []),
    ...(checking.length ? ["", checkTitle, ...checking.map((c) => `- ${c}`)] : []),
  ].join("\n");
  const html = [
    `<p>Hello,</p><p>${escapeHtml(intro)}</p>`,
    summary.length ? `${htmlTable(SUMMARY_HEADERS, summary)}<p style="color:#666;font-size:13px;">${escapeHtml(rule)}</p>` : "",
    checking.length ? `<p><b>${escapeHtml(checkTitle)}</b></p><ul>${checking.map((c) => `<li>${escapeHtml(c)}</li>`).join("")}</ul>` : "",
  ].join("");
  return { subject, text, html, csv: buildCsv(CSV_HEADERS, csvRows), filename: `site-attendance-${input.month}.csv` };
}
