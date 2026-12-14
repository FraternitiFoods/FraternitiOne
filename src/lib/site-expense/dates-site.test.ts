import { describe, expect, it } from "vitest";
import { addDaysKey, dateFromKey, diffDays, entryDateKey, isValidDateKey, istDateKey, keyFromDbDate, monthStartKey } from "./dates";
import { matchSite, siteNameKey, validateSiteName } from "./site-match";

describe("India dates", () => {
  it("an instant late in the UTC evening is already the next India day", () => {
    expect(istDateKey(new Date("2026-12-06T19:00:00Z"))).toBe("2026-12-07"); // 00:30 IST
    expect(istDateKey(new Date("2026-12-06T18:29:00Z"))).toBe("2026-12-06");
  });
  it("round-trips through @db.Date", () => {
    expect(keyFromDbDate(dateFromKey("2026-12-07"))).toBe("2026-12-07");
    expect(isValidDateKey("2026-02-30")).toBe(false);
    expect(addDaysKey("2026-12-31", 1)).toBe("2027-01-01");
    expect(diffDays("2026-12-01", "2026-12-08")).toBe(7);
    expect(monthStartKey("2026-12-17")).toBe("2026-12-01");
  });
  it("entry date = chosen date, else the submit day", () => {
    const submit = new Date("2026-12-06T19:00:00Z");
    expect(entryDateKey("2026-12-01", submit)).toBe("2026-12-01");
    expect(entryDateKey("", submit)).toBe("2026-12-07");
    expect(entryDateKey("garbage", submit)).toBe("2026-12-07");
  });
});

describe("sites", () => {
  const sites = [{ name: "Madurai" }, { name: "T-RAIPUR" }, { name: "T- Ashok vihar" }];
  it("exact match ignores case, spaces and punctuation", () => {
    expect(matchSite("t raipur", sites, { loose: false })).toMatchObject({ kind: "match", site: { name: "T-RAIPUR" } });
    expect(matchSite("Raipur", sites, { loose: false }).kind).toBe("none");
    expect(matchSite("Raipur", sites, { loose: true }).kind).toBe("match");
    expect(matchSite("", sites, { loose: true }).kind).toBe("none");
  });
  it("site name rules (5.1)", () => {
    expect(validateSiteName("Madurai")).toBeNull();
    expect(validateSiteName("  ")).not.toBeNull();
    expect(validateSiteName("x".repeat(91))).not.toBeNull();
    for (const ch of "[]:*?/\\") expect(validateSiteName(`a${ch}b`), ch).not.toBeNull();
    expect(siteNameKey("  Madurai  Site ")).toBe("madurai site");
  });
});
