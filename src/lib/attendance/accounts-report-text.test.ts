import { describe, expect, it } from "vitest";
import { buildAccountsReport, type ReportDay } from "./accounts-report-text";

const day = (dateKey: string, over: Partial<ReportDay> = {}): ReportDay => ({ userId: "u1", dateKey, siteName: "Indore", status: "COMPLETE", reviewStatus: "OK", dayType: "FULL", late: false, flags: [], inClock: "9:00 AM", outClock: "6:00 PM", hoursWorked: 9, ...over });
const keys = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07"];

describe("buildAccountsReport", () => {
  const r = buildAccountsReport({
    month: "2026-12",
    dateKeys: keys,
    people: [
      { userId: "u1", name: "Ravi", sites: "Indore", codes: ["P", "H", "N", "P", "R", "–", "A"] },
      { userId: "u2", name: "New Person", sites: "Cuttack", codes: ["", "", "", "", "", "", ""] },
    ],
    days: [
      day(keys[0], { late: true, breakup: { own: { name: "Indore", min: 480 }, others: [], away: 60, noSignal: 0 } }),
      day(keys[1], { dayType: "HALF", hoursWorked: 5 }),
      day(keys[2], { status: "NO_CHECKOUT", reviewStatus: "PENDING", dayType: null, outClock: "", hoursWorked: null }),
      day(keys[3], { reviewStatus: "PENDING", flags: ["Outside site"] }),
      day(keys[4], { reviewStatus: "REJECTED" }),
    ],
  });

  it("counts only accepted days; no check out and pending review go to Needs checking", () => {
    expect(r.subject).toBe("Site attendance report: December 2026");
    expect(r.text).toContain("- Ravi (Indore): Present days 1.5, Full 1, Half 1, Short 0, Late 1, Absent 2, Needs checking 2, Hours 14h 0 mins, At site 8h 0 mins, Other places 0 mins, Away 1h 0 mins, No signal 0 mins");
    expect(r.text).toContain("- Ravi, 03 Dec 2026 (Indore): in 9:00 AM, out -. No check out");
    expect(r.text).toContain("- Ravi, 04 Dec 2026 (Indore): in 9:00 AM, out 6:00 PM. Needs checking: Was away from the site");
  });

  it("has one CSV line per real day or absence, none for Sundays or before joining", () => {
    const lines = r.csv.trim().split("\r\n");
    expect(lines).toHaveLength(1 + 6);
    expect(lines[1]).toBe("2026-12-01,Ravi,Indore,9:00 AM,6:00 PM,9,Full day,1,Yes,Late,8,0,1,0,\"Indore: 8h 0 mins, Away: 1h 0 mins\"");
    expect(lines[3]).toBe("2026-12-03,Ravi,Indore,9:00 AM,,,No check out,0,,,,,,,");
    expect(lines[6]).toBe("2026-12-07,Ravi,Indore,,,,Absent,0,,,,,,,");
    expect(r.csv).not.toContain("New Person");
    expect(r.html).not.toContain("New Person");
    expect(r.filename).toBe("site-attendance-2026-12.csv");
  });

  it("says so when a month has nothing", () => {
    expect(buildAccountsReport({ month: "2026-11", dateKeys: keys, people: [], days: [] }).text).toContain("No site supervisor attendance was recorded in November 2026.");
  });
});
