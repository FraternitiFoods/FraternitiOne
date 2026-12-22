import { describe, expect, it } from "vitest";
import type { DayRow, MonthGrid } from "./admin-data";
import { buildSheetPayload, monthKeysFor, monthRows, todayRows } from "./sheet-sync";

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
    expect(row).toEqual(["Ravi", "Indore", "COMPLETE", "09:10", "18:00", "8.5", "", "", "OK"]);
    expect(row.join("|")).not.toContain("9999999999");
  });

  it("shows an open day with no check-out, late and flags", () => {
    const open = day({ status: "OPEN", hoursWorked: null, late: true, flags: ["Outside site", "Weak GPS"], reviewStatus: "PENDING", events: [{ id: "e1", type: "CHECK_IN", time: "10:05", hasPhoto: false, distanceM: null }] });
    expect(todayRows([open], [])[0]).toEqual(["Ravi", "Indore", "IN PROGRESS", "10:05", "", "", "Yes", "Outside site, Weak GPS", "To review"]);
  });

  it("appends supervisors who have not checked in", () => {
    const rows = todayRows([day()], [{ id: "u2", name: "Asha", sites: ["Cuttack", "Ayodhya"] }]);
    expect(rows[1]).toEqual(["Asha", "Cuttack, Ayodhya", "NOT CHECKED IN", "", "", "", "", "", ""]);
  });

  it("returns no rows for an empty day", () => {
    expect(todayRows([], [])).toEqual([]);
  });
});

describe("monthRows", () => {
  const grid: MonthGrid = {
    month: "2026-02",
    dateKeys: Array.from({ length: 28 }, (_, i) => `2026-02-${String(i + 1).padStart(2, "0")}`),
    rows: [{ userId: "u1", name: "Ravi", sites: "Indore", codes: Array.from({ length: 28 }, () => "P" as const), totals: { presentDays: 28, late: 0, absent: 0, toReview: 0 } }],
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
  it("returns the current month and the 3 before it, across a year boundary", () => {
    expect(monthKeysFor("2026-02-10")).toEqual(["2026-02", "2026-01", "2025-12", "2025-11"]);
  });
});

describe("buildSheetPayload", () => {
  it("carries the as-of stamp", () => {
    expect(buildSheetPayload({ rows: [], notYet: [], grids: [], asOf: "2026-12-22 10:00" })).toEqual({ today: [], months: [], asOf: "2026-12-22 10:00" });
  });
});
