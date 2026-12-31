import { buildCsv } from "@/lib/csv";
import { BREAKUP_HEADERS, breakupParts, breakupText, decimalHours, type Breakup } from "./breakup";
import { dayNotes, dayStatus, escapeHtml, formatHours, htmlTable, niceDate, niceMonth, type DayTextInput } from "./format";
import { wording, type AttGroup } from "./groups";
import { LEAVE_LEGEND, type GridCode, type LeaveTotals } from "./leave";

/**
 * Monthly report for Accounts: a summary table in the mail + a day-by-day CSV. Pure, unit-tested.
 * A day without a check out, still open, or waiting for review is NOT counted: it is listed under "Needs checking", so nobody
 * is paid for a day the Admin has not accepted.
 */
export type ReportDay = DayTextInput & { userId: string; dateKey: string; siteName: string; inClock: string; outClock: string; hoursWorked: number | null; breakup?: Breakup | null };
export type ReportPerson = { userId: string; name: string; sites: string; codes: readonly GridCode[]; leave?: LeaveTotals | null };
export type ReportInput = { group?: AttGroup; month: string; dateKeys: readonly string[]; people: readonly ReportPerson[]; days: readonly ReportDay[] };

type Judged = { label: string; counts: number; needsChecking: boolean };

function judge(d: ReportDay, group: AttGroup): Judged {
  const status = dayStatus(d, group);
  if (status === "Rejected") return { label: "Rejected", counts: 0, needsChecking: false };
  if (status !== "Done") return { label: d.status === "OPEN" ? "No check out" : status, counts: 0, needsChecking: true };
  if (d.dayType === "FULL") return { label: "Full day", counts: 1, needsChecking: false };
  if (d.dayType === "HALF") return { label: "Half day", counts: 0.5, needsChecking: false };
  return { label: d.dayType === "SHORT" ? "Short day" : "Absent", counts: 0, needsChecking: false };
}

const CSV_HEADERS = ["Date", "Supervisor", "Site", "In", "Out", "Hours", "Day", "Counts as", "Late", "Note", ...BREAKUP_HEADERS, "Where"];
const NO_BREAKUP = ["", "", "", "", ""];
const SUMMARY_HEADERS = ["Name", "Site", "Present days", "Full", "Half", "Short", "Late", "Absent", "Needs checking", "Hours", ...BREAKUP_HEADERS];
/** Company only, in the order of the leave cells below. */
const LEAVE_HEADERS = ["Work from home", "Casual leave", "Sick leave", "Unpaid leave"];

export function buildAccountsReport(input: ReportInput): { subject: string; text: string; html: string; csv: string; filename: string } {
  const group = input.group ?? "SITE";
  const company = group === "COMPANY";
  const t = (s: string) => wording(group, s);
  const summaryHeaders = [...SUMMARY_HEADERS.map(t), ...(company ? LEAVE_HEADERS : [])];
  const dayOf = new Map(input.days.map((d) => [`${d.userId}|${d.dateKey}`, d]));
  const summary: string[][] = [];
  const checking: string[] = [];
  const csvRows: (string | number)[][] = [];

  for (const p of input.people) {
    let present = 0, full = 0, half = 0, short = 0, late = 0, absent = 0, needs = 0, hours = 0, any = false;
    const counted: (Breakup | null | undefined)[] = [];
    input.dateKeys.forEach((key, i) => {
      const d = dayOf.get(`${p.userId}|${key}`);
      if (!d) {
        const code = p.codes[i];
        const half = code.startsWith("½");
        const leave = LEAVE_LEGEND[half ? code.slice(1) : code];
        if (leave) {
          any = true;
          if (half) absent += 0.5;
          csvRows.push([key, p.name, p.sites, "", "", "", half ? `${leave} (half), other half absent` : leave, 0, "", "", ...NO_BREAKUP]);
          return;
        }
        if (code !== "A") return; // Sunday, holiday, before joining: nothing to report
        any = true;
        absent++;
        csvRows.push([key, p.name, p.sites, "", "", "", "Absent", 0, "", "", ...NO_BREAKUP]);
        return;
      }
      any = true;
      const j = judge(d, group);
      present += j.counts;
      if (j.needsChecking) {
        needs++;
        checking.push(`${p.name}, ${niceDate(key)} (${d.siteName}): in ${d.inClock || "-"}, out ${d.outClock || "-"}. ${[j.label, dayNotes(d, group)].filter(Boolean).join(": ")}`);
      } else if (j.label === "Rejected" || j.label === "Absent") absent++;
      else {
        if (j.label === "Full day") full++;
        else if (j.label === "Half day") half++;
        else short++;
        if (d.late) late++;
        hours += d.hoursWorked ?? 0;
        counted.push(d.breakup);
      }
      csvRows.push([key, p.name, d.siteName, d.inClock, d.outClock, d.hoursWorked ?? "", j.label, j.counts, d.late ? "Yes" : "", dayNotes(d, group), ...(d.breakup ? [...breakupParts([d.breakup]).map(decimalHours), breakupText(d.breakup)] : NO_BREAKUP)]);
    });
    if (any) summary.push([p.name, p.sites, String(present), String(full), String(half), String(short), String(late), String(absent), String(needs), formatHours(hours), ...breakupParts(counted).map((m) => formatHours(m / 60)), ...(company ? [p.leave?.WFH ?? 0, p.leave?.CASUAL ?? 0, p.leave?.SICK ?? 0, p.leave?.UNPAID ?? 0].map(String) : [])]);
  }

  const when = niceMonth(input.month);
  const subject = `${t("Site")} attendance report: ${when}`;
  const intro = summary.length ? `${company ? "Company employee" : "Site supervisor"} attendance for ${when}. The attached file has every day (opens in Excel).` : `No ${company ? "company employee" : "site supervisor"} attendance was recorded in ${when}.`;
  const rule = "Present days = full days + half days (0.5 each). Short days count as 0. " + t("At site, Other places, Away and No signal show where the Hours were spent; they do not change the day count.") + (company ? " Work from home and leave days are listed separately and are not in present days." : "");
  const checkTitle = "Needs checking (not counted in present days). Please ask the Admin before paying for these:";

  const text = [
    `Hello,`, "", intro,
    ...(summary.length ? ["", rule, "", ...summary.map((r) => `- ${r[0]} (${r[1]}): ` + summaryHeaders.slice(2).map((h, i) => `${h} ${r[i + 2]}`).join(", "))] : []),
    ...(checking.length ? ["", checkTitle, ...checking.map((c) => `- ${c}`)] : []),
  ].join("\n");
  const html = [
    `<p>Hello,</p><p>${escapeHtml(intro)}</p>`,
    summary.length ? `${htmlTable(summaryHeaders, summary)}<p style="color:#666;font-size:13px;">${escapeHtml(rule)}</p>` : "",
    checking.length ? `<p><b>${escapeHtml(checkTitle)}</b></p><ul>${checking.map((c) => `<li>${escapeHtml(c)}</li>`).join("")}</ul>` : "",
  ].join("");
  return { subject, text, html, csv: buildCsv(CSV_HEADERS.map(t), csvRows), filename: `${company ? "company" : "site"}-attendance-${input.month}.csv` };
}
