import { describe, it, expect } from "vitest";
import { financialYearOf, formatPoNumber, normalizePoPrefix, parsePoSerial } from "./po-number-format";

describe("financialYearOf (April..March, India time)", () => {
  it("rolls over on 1 April IST", () => {
    expect(financialYearOf(new Date("2026-03-31T10:00:00+05:30"))).toBe("25-26");
    expect(financialYearOf(new Date("2026-04-01T00:30:00+05:30"))).toBe("26-27");
    expect(financialYearOf(new Date("2026-12-02T12:00:00+05:30"))).toBe("26-27");
    expect(financialYearOf(new Date("2027-03-31T23:59:00+05:30"))).toBe("26-27");
  });
  it("uses India time, not UTC, at the boundary", () => {
    // 31 Mar 20:00 UTC is already 1 Apr 01:30 IST
    expect(financialYearOf(new Date("2026-03-31T20:00:00Z"))).toBe("26-27");
  });
});

describe("formatPoNumber / parsePoSerial (FF/PO/<FY>/<NNNN>)", () => {
  it("pads the serial to 4 digits", () => {
    expect(formatPoNumber("FF/PO", "26-27", 1)).toBe("FF/PO/26-27/0001");
    expect(formatPoNumber("FF/PO", "26-27", 42)).toBe("FF/PO/26-27/0042");
  });
  it("does not truncate a serial wider than 4 digits", () => {
    expect(formatPoNumber("FF/PO", "26-27", 12345)).toBe("FF/PO/26-27/12345");
  });
  it("round-trips", () => {
    expect(parsePoSerial(formatPoNumber("FF/PO", "26-27", 7), "FF/PO", "26-27")).toBe(7);
  });
  it("ignores another FY, another prefix, the legacy format or a bad tail", () => {
    const n = formatPoNumber("FF/PO", "26-27", 7);
    expect(parsePoSerial(n, "FF/PO", "27-28")).toBeNull();
    expect(parsePoSerial(n, "XX/PO", "26-27")).toBeNull();
    expect(parsePoSerial("FF-PO-2026-0007", "FF/PO", "26-27")).toBeNull();
    expect(parsePoSerial("FF/PO/26-27/ABCD", "FF/PO", "26-27")).toBeNull();
  });
});

describe("normalizePoPrefix", () => {
  it("maps the legacy dash default and blanks to FF/PO, keeps a custom prefix", () => {
    expect(normalizePoPrefix("FF-PO")).toBe("FF/PO");
    expect(normalizePoPrefix("")).toBe("FF/PO");
    expect(normalizePoPrefix(undefined)).toBe("FF/PO");
    expect(normalizePoPrefix("ABC/PO")).toBe("ABC/PO");
  });
});
