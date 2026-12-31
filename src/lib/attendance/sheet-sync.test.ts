import { describe, expect, it } from "vitest";
import type { DayRow, MonthGrid } from "./admin-data";
import { archiveRows, buildSheetPayload, monthKeysFor, monthRows, todayRows } from "./sheet-sync";

const NONE = ["", "", "", "", ""];
const day = (over: Partial<DayRow> = {}): DayRow => ({
  id: "d1",
  userId: "u1",
  userName: "Ravi",
  mobile: "9999999999",
  siteId: "s1",
  siteName: "Indore",
  dateKey: "2026-12-22",
  status: "COMPLETE",
  dayType: "FULL",
  hoursWorked: 8.5,
  inClock: "9:10 AM",
  outClock: "6:00 PM",
  workedText: "8h 30 mins",
  breakup: null,
  late: false,
  reviewStatus: "OK",
  reviewReason: null,
  flags: [],
  strip: [],
  events: [
    { id: "e1", type: "CHECK_IN", time: "09:10", hasPhoto: true, distanceM: 10 },
    { id: "e2", type: "CHECK_OUT", time: "18:00", hasPhoto: true, distanceM: 12 },
  ],
  tracking: null,
  ...over,
});

describe("todayRows", () => {
  it("maps a finished day and never includes the mobile number", () => {
    const [row] = todayRows([day()], []);
    expect(row).toEqual(["Ravi", "Indore", "9:10 AM", "6:00 PM", "8h 30 mins", "Done", "", ...NONE]);
    expect(row.join("|")).not.toContain("9999999999");
  });

  it("puts the time per place in the last five columns", () => {
    const breakup = { own: { name: "Indore", min: 310 }, others: [{ name: "Cuttack", min: 80 }], away: 90, noSignal: 30 };
    expect(todayRows([day({ breakup })], [])[0].slice(7)).toEqual(["05:10", "01:20", "01:30", "00:30", "Indore: 5h 10 mins, Cuttack: 1h 20 mins, Away: 1h 30 mins, No signal: 30 mins"]);
  });

  it("shows an open day with no check-out, late and flags", () => {
    const open = day({ status: "OPEN", hoursWorked: null, late: true, flags: ["Outside site", "Weak GPS"], reviewStatus: "PENDING", dayType: null, inClock: "10:05 AM", outClock: "", workedText: "" });
    expect(todayRows([open], [])[0]).toEqual(["Ravi", "Indore", "10:05 AM", "", "", "On site", "Late, was away from the site, phone location was weak", ...NONE]);
  });

  it("appends supervisors who have not checked in", () => {
    const rows = todayRows([day()], [{ id: "u2", name: "Asha", sites: ["Cuttack", "Ayodhya"] }]);
    expect(rows[1]).toEqual(["Asha", "Cuttack, Ayodhya", "", "", "", "Not come", "", ...NONE]);
  });

  it("returns no rows for an empty day", () => {
    expect(todayRows([], [])).toEqual([]);
  });
});

describe("monthRows", () => {
  const grid: MonthGrid = {
    month: "2026-02",
    dateKeys: Array.from({ length: 28 }, (_, i) => `2026-02-${String(i + 1).padStart(2, "0")}`),
    rows: [{ userId: "u1", name: "Ravi", sites: "Indore", codes: Array.from({ length: 28 }, () => "P" as const), tips: [], totals: { presentDays: 28, late: 0, absent: 0, toReview: 0 } }],
  };

  it("pads short months to 31 day columns and adds totals", () => {
    const [row] = monthRows([grid]);
    expect(row).toHaveLength(3 + 31 + 4);
    expect(row.slice(0, 3)).toEqual(["2026-02", "Ravi", "Indore"]);
    expect(row.slice(3 + 28, 3 + 31)).toEqual(["", "", ""]);
    expect(row.slice(-4)).toEqual(["28", "0", "0", "0"]);
  });
});

describe("monthKeysFor", () => {
  it("returns the current month and the one before it, across a year boundary", () => {
    expect(monthKeysFor("2026-01-10")).toEqual(["2026-01", "2025-12"]);
  });
});

describe("archiveRows", () => {
  it("puts the date first, then the Today cells, and never carries the mobile number", () => {
    const [row] = archiveRows([day({ dateKey: "2026-12-21" })]);
    expect(row).toEqual(["2026-12-21", "Ravi", "Indore", "9:10 AM", "6:00 PM", "8h 30 mins", "Done", "", ...NONE]);
    expect(row.join("|")).not.toContain("9999999999");
  });

  it("has no row for a supervisor who did not check in (that exists only in the Today view)", () => {
    expect(archiveRows([])).toEqual([]);
    expect(buildSheetPayload({ rows: [], recentRows: [], notYet: [{ id: "u2", name: "Asha", sites: ["Cuttack"] }], grids: [], asOf: "x" }).archive).toEqual([]);
  });
});

describe("buildSheetPayload", () => {
  it("carries the as-of stamp and keeps Today and Archive separate", () => {
    expect(buildSheetPayload({ rows: [], recentRows: [], notYet: [], grids: [], asOf: "2026-12-22 10:00" })).toEqual({ today: [], months: [], archive: [], asOf: "2026-12-22 10:00" });
    const p = buildSheetPayload({ rows: [day()], recentRows: [day(), day({ dateKey: "2026-12-21" })], notYet: [], grids: [], asOf: "x" });
    expect(p.today).toHaveLength(1);
    expect(p.archive.map((r) => r[0])).toEqual(["2026-12-22", "2026-12-21"]);
  });
});
