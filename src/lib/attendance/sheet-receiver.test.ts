import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TODAY_HEADERS } from "./sheet-sync";

/**
 * Tests the pure helpers of docs/attendance-sheet-receiver.gs (the script pasted into Google Apps Script),
 * loaded from the real file, so what is tested is exactly what runs in the sheet. The rest of the script needs Google services.
 */
type Row = string[];
type Merge = { updates: { index: number; row: Row }[]; appends: Row[]; frozen: number };
const src = readFileSync(join(process.cwd(), "docs", "attendance-sheet-receiver.gs"), "utf8");
const gs = new Function(`${src}\nreturn { mergeKeyed_, cleanRows_, shiftDateKey_, archiveWindowStart_, prevMonthKey_, normRow_, shouldTick_, TODAY_HEADERS, ARCHIVE_HEADERS };`)() as {
  mergeKeyed_: (existing: Row[], incoming: Row[], keyCols: number[], canUpdate: (r: Row) => boolean) => Merge;
  cleanRows_: (rows: unknown[], width: number, firstRe: RegExp, maxFirst: string) => Row[];
  shiftDateKey_: (key: string, days: number) => string;
  archiveWindowStart_: (todayKey: string) => string;
  prevMonthKey_: (todayKey: string) => string;
  normRow_: (row: unknown[], width: number) => Row;
  shouldTick_: (slot: string, lastSlot: string | null) => boolean;
  TODAY_HEADERS: string[];
  ARCHIVE_HEADERS: string[];
};

const TODAY = "2026-12-22";
const windowStart = gs.archiveWindowStart_(TODAY); // 2026-12-20
const canUpdate = (r: Row) => r[0] >= windowStart;
const arch = (date: string, who: string, status = "COMPLETE", site = "Indore"): Row => [date, who, site, status, "09:00", "18:00", "9", "", "", "OK"];

describe("columns", () => {
  it("are the same in the app and in the script", () => {
    expect(gs.TODAY_HEADERS).toEqual([...TODAY_HEADERS]);
    expect(gs.ARCHIVE_HEADERS).toEqual(["Date", ...TODAY_HEADERS]);
  });
});

describe("COMPANY_SHEET switch", () => {
  it("renames the columns and the backups, so one sheet never cleans up the other one's backups", () => {
    expect(src).toContain("var COMPANY_SHEET = false;"); // the file as it is = the supervisors' sheet
    const company = new Function(`${src.replace("var COMPANY_SHEET = false;", "var COMPANY_SHEET = true;")}\nreturn { TODAY_HEADERS, BACKUP_PREFIX };`)() as { TODAY_HEADERS: string[]; BACKUP_PREFIX: string };
    expect(company.TODAY_HEADERS.slice(0, 2)).toEqual(["Employee", "Office"]);
    expect(company.TODAY_HEADERS).toHaveLength(TODAY_HEADERS.length);
    expect(company.BACKUP_PREFIX.indexOf("Attendance backup ")).not.toBe(0);
  });
});

describe("shouldTick_", () => {
  it("runs once per hour between 6 AM and 11 PM, and again in the next hour or on the next day", () => {
    expect(gs.shouldTick_("2026-12-29 08", null)).toBe(true);
    expect(gs.shouldTick_("2026-12-29 08", "2026-12-29 08")).toBe(false);
    expect(gs.shouldTick_("2026-12-29 09", "2026-12-29 08")).toBe(true);
    expect(gs.shouldTick_("2026-12-30 08", "2026-12-29 08")).toBe(true);
    expect(gs.shouldTick_("2026-12-29 06", null)).toBe(true);
    expect(gs.shouldTick_("2026-12-29 23", null)).toBe(true);
    expect(gs.shouldTick_("2026-12-29 05", null)).toBe(false);
    expect(gs.shouldTick_("2026-12-29 00", null)).toBe(false);
  });
});

describe("date helpers", () => {
  it("shifts dates across month and year ends", () => {
    expect(gs.shiftDateKey_("2026-03-01", -1)).toBe("2026-02-28");
    expect(gs.shiftDateKey_("2026-01-01", -2)).toBe("2025-12-30");
    expect(gs.archiveWindowStart_(TODAY)).toBe("2026-12-20");
  });
  it("finds the previous month, also in January", () => {
    expect(gs.prevMonthKey_("2026-12-22")).toBe("2026-11");
    expect(gs.prevMonthKey_("2026-01-05")).toBe("2025-12");
  });
});

describe("mergeKeyed_ (Archive rules)", () => {
  const keyCols = [0, 1, 2];

  it("appends a day that is not in the sheet yet", () => {
    const r = gs.mergeKeyed_([], [arch("2026-12-22", "Ravi")], keyCols, canUpdate);
    expect(r.appends).toEqual([arch("2026-12-22", "Ravi")]);
    expect(r.updates).toEqual([]);
  });

  it("updates a row inside the 2-day correction window, only when something changed", () => {
    const existing = [arch("2026-12-21", "Ravi", "OPEN")];
    const changed = gs.mergeKeyed_(existing, [arch("2026-12-21", "Ravi", "COMPLETE")], keyCols, canUpdate);
    expect(changed.updates).toEqual([{ index: 0, row: arch("2026-12-21", "Ravi", "COMPLETE") }]);
    const sameAgain = gs.mergeKeyed_([[...arch("2026-12-21", "Ravi"), "stamp"]], [arch("2026-12-21", "Ravi")], keyCols, canUpdate);
    expect(sameAgain.updates).toEqual([]);
    expect(sameAgain.appends).toEqual([]);
  });

  it("never touches a frozen row, even if the database now says something else", () => {
    const existing = [arch("2026-12-19", "Ravi", "COMPLETE")];
    const r = gs.mergeKeyed_(existing, [arch("2026-12-19", "Ravi", "MANUAL")], keyCols, canUpdate);
    expect(r.updates).toEqual([]);
    expect(r.appends).toEqual([]);
    expect(r.frozen).toBe(1);
  });

  it("DB lost: an empty push removes and changes nothing", () => {
    const existing = [arch("2026-12-01", "Ravi"), arch("2026-12-21", "Ravi")];
    const r = gs.mergeKeyed_(existing, [], keyCols, canUpdate);
    expect(r).toEqual({ updates: [], appends: [], frozen: 0 });
  });

  it("DB restored with older data: old days stay as they are, only missing days are appended", () => {
    const existing = [arch("2026-12-10", "Ravi", "COMPLETE")];
    const r = gs.mergeKeyed_(existing, [arch("2026-12-10", "Ravi", "NO_CHECKOUT"), arch("2026-12-11", "Ravi")], keyCols, canUpdate);
    expect(r.updates).toEqual([]);
    expect(r.appends).toEqual([arch("2026-12-11", "Ravi")]);
  });

  it("two supervisors or two sites on the same day are different rows", () => {
    const r = gs.mergeKeyed_([], [arch("2026-12-22", "Ravi"), arch("2026-12-22", "Asha"), arch("2026-12-22", "Ravi", "COMPLETE", "Cuttack")], keyCols, canUpdate);
    expect(r.appends).toHaveLength(3);
  });

  it("the same key twice in one push gives one row (last wins)", () => {
    const r = gs.mergeKeyed_([], [arch("2026-12-22", "Ravi", "OPEN"), arch("2026-12-22", "Ravi", "COMPLETE")], keyCols, canUpdate);
    expect(r.appends).toEqual([arch("2026-12-22", "Ravi", "COMPLETE")]);
  });
});

describe("mergeKeyed_ (Data_Months rules)", () => {
  const prev = gs.prevMonthKey_(TODAY);
  const canUpdateMonth = (r: Row) => r[0] >= prev;
  const mrow = (month: string, who: string, p: string): Row => [month, who, "Indore", p, "P"];

  it("updates this and last month, freezes older months", () => {
    const existing = [mrow("2026-12", "Ravi", "P"), mrow("2026-11", "Ravi", "P"), mrow("2026-10", "Ravi", "P")];
    const incoming = [mrow("2026-12", "Ravi", "L"), mrow("2026-11", "Ravi", "L"), mrow("2026-10", "Ravi", "L")];
    const r = gs.mergeKeyed_(existing, incoming, [0, 1], canUpdateMonth);
    expect(r.updates.map((u) => u.index)).toEqual([0, 1]);
    expect(r.frozen).toBe(1);
  });

  it("a month that rolled out of the app's 4-month window stays in the sheet", () => {
    const existing = [mrow("2026-08", "Ravi", "P"), mrow("2026-12", "Ravi", "P")];
    const r = gs.mergeKeyed_(existing, [mrow("2026-12", "Ravi", "P")], [0, 1], canUpdateMonth);
    expect(r).toEqual({ updates: [], appends: [], frozen: 0 });
  });
});

describe("cleanRows_", () => {
  const re = /^\d{4}-\d{2}-\d{2}$/;
  it("drops rows with a bad date, a future date, no supervisor, or the wrong shape; pads short rows", () => {
    const rows = [arch("2026-12-22", "Ravi"), arch("12/22/2026", "Ravi"), arch("2027-01-01", "Ravi"), arch("2026-12-22", ""), "not a row", ["2026-12-21", "Asha"]];
    const out = gs.cleanRows_(rows, 10, re, TODAY);
    expect(out.map((r) => r[1])).toEqual(["Ravi", "Asha"]);
    expect(out[1]).toHaveLength(10);
  });
  it("turns numbers and nulls into strings", () => {
    expect(gs.normRow_([1, null, undefined, "x"], 5)).toEqual(["1", "", "", "x", ""]);
  });
});
