import { describe, expect, it } from "vitest";
import {
  addAmounts,
  balanceOf,
  buildToken,
  emptyAmounts,
  isPayCol,
  isTokenPaid,
  normalizeSection,
  requestedFromExpense,
  shiftDay,
  totalOf,
  totalsOf,
  type TokenRow,
} from "./site-expense-token-calc";
import { givenFieldName, parseGivenFields, parseTokenDate, parseTokenLineForm } from "./site-expense-token-input";

const amt = (A = 0, B = 0, P = 0) => ({ A, B, P });

describe("amounts and balance", () => {
  it("a Pay Type puts the requested money in its own column; an unknown one requests nothing", () => {
    expect(requestedFromExpense("A", 2500)).toEqual(amt(2500, 0, 0));
    expect(requestedFromExpense("B", 100)).toEqual(amt(0, 100, 0));
    expect(requestedFromExpense("P", 7)).toEqual(amt(0, 0, 7));
    expect(requestedFromExpense(null, 100)).toEqual(emptyAmounts());
    expect(requestedFromExpense("X", 100)).toEqual(emptyAmounts());
    expect(isPayCol("A")).toBe(true);
    expect(isPayCol("a")).toBe(false);
  });

  it("balance = requested - given over all three columns (no assumption about what A / B / P mean)", () => {
    expect(balanceOf(amt(1000, 500, 0), amt(0, 0, 0))).toBe(1500);
    // Given can sit in a different column than the request.
    expect(balanceOf(amt(1000, 0, 0), amt(0, 400, 100))).toBe(500);
    expect(balanceOf(amt(1000, 0, 0), amt(1000, 0, 0))).toBe(0);
    expect(balanceOf(amt(1000, 0, 0), amt(1200, 0, 0))).toBe(-200);
  });

  it("adds in whole paise", () => {
    expect(addAmounts(amt(0.1, 0, 0), amt(0.2, 0, 0)).A).toBe(0.3);
    expect(totalOf(amt(0.1, 0.2, 0))).toBe(0.3);
  });

  it("Token Paid follows Given: paid once given reaches requested", () => {
    expect(isTokenPaid(2500, 0)).toBe(false);
    expect(isTokenPaid(2500, 1000)).toBe(false);
    expect(isTokenPaid(2500, 2500)).toBe(true);
    expect(isTokenPaid(2500, 3000)).toBe(true);
    expect(isTokenPaid(0, 0)).toBe(false); // nothing requested is not "paid"
    expect(isTokenPaid(0.3, 0.1 + 0.2)).toBe(true); // paise, no float drift
  });

  it("no Token section means the Site section", () => {
    expect(normalizeSection(null)).toBe("SITE");
    expect(normalizeSection("")).toBe("SITE");
    expect(normalizeSection("nonsense")).toBe("SITE");
    expect(normalizeSection("OTHER_MISC")).toBe("OTHER_MISC");
  });
});

const row = (over: Partial<TokenRow> & { id: string }): TokenRow => ({
  key: `e:${over.id}`,
  kind: "EXPENSE",
  section: "SITE",
  siteId: "s1",
  siteName: "Alpha",
  filledBy: "Ravi",
  date: "2026-12-07",
  location: null,
  particulars: "Civil Labour",
  requested: amt(),
  given: amt(),
  ...over,
});

describe("buildToken", () => {
  const rows: TokenRow[] = [
    row({ id: "1", particulars: "Civil Labour", requested: amt(2500), given: amt(1000) }),
    row({ id: "2", particulars: "Paint Material", requested: amt(0, 700), given: amt() }),
    row({ id: "3", filledBy: "Anil", requested: amt(0, 0, 300), given: amt(0, 0, 300) }),
    row({ id: "4", siteId: "s0", siteName: "Aardvark", filledBy: "Zed", requested: amt(50), given: amt() }),
    row({ id: "5", key: "l:5", kind: "LINE", section: "VENDOR_CONTRACTORS", siteId: null, siteName: null, filledBy: null, location: "Indore", particulars: "Cement vendor", requested: amt(10000), given: amt(4000) }),
    row({ id: "6", key: "l:6", kind: "LINE", section: "OTHER_MISC", siteId: null, siteName: null, filledBy: null, particulars: "Tea", requested: amt(0, 200), given: amt(0, 200) }),
  ];
  const t = buildToken(rows);
  const site = t.sections[0];

  it("always returns the three sections in order", () => {
    expect(t.sections.map((s) => s.section)).toEqual(["SITE", "VENDOR_CONTRACTORS", "OTHER_MISC"]);
    expect(t.rowCount).toBe(6);
    expect(buildToken([]).sections.every((s) => s.rows.length === 0 && s.totals.balance === 0)).toBe(true);
  });

  it("Site section: grouped by site, then by who filled it, each with a total", () => {
    expect(site.siteGroups.map((g) => g.siteName)).toEqual(["Aardvark", "Alpha"]);
    const alpha = site.siteGroups[1];
    expect(alpha.people.map((p) => p.name)).toEqual(["Anil", "Ravi"]);
    const ravi = alpha.people[1];
    expect(ravi.rows.map((r) => r.particulars)).toEqual(["Civil Labour", "Paint Material"]);
    expect(ravi.totals).toMatchObject({ requested: amt(2500, 700, 0), given: amt(1000, 0, 0), requestedTotal: 3200, givenTotal: 1000, balance: 2200 });
    expect(alpha.totals).toMatchObject({ requestedTotal: 3500, givenTotal: 1300, balance: 2200 });
  });

  it("section totals per column, and a grand total over all three sections", () => {
    expect(site.totals).toMatchObject({ requested: amt(2550, 700, 300), given: amt(1000, 0, 300), balance: 2250 });
    expect(t.sections[1].totals).toMatchObject({ requested: amt(10000), given: amt(4000), balance: 6000 });
    expect(t.sections[2].totals).toMatchObject({ requested: amt(0, 200), given: amt(0, 200), balance: 0 });
    expect(t.grand).toMatchObject({ requested: amt(12550, 900, 300), given: amt(5000, 200, 300), requestedTotal: 13750, givenTotal: 5500, balance: 8250 });
  });

  it("the grand total equals the sum of the section totals", () => {
    const sum = t.sections.reduce((n, s) => n + s.totals.balance, 0);
    expect(sum).toBe(t.grand.balance);
    expect(totalsOf(rows)).toEqual(t.grand);
  });
});

describe("days", () => {
  it("shiftDay moves across month ends", () => {
    expect(shiftDay("2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftDay("2026-03-01", -1)).toBe("2026-02-28");
  });
});

describe("parseGivenFields", () => {
  it("reads every row's three columns; blank = 0", () => {
    const r = parseGivenFields({
      [givenFieldName("e:x1", "A")]: "1,000",
      [givenFieldName("e:x1", "B")]: "",
      [givenFieldName("e:x1", "P")]: "50.5",
      [givenFieldName("l:y2", "A")]: "0",
      unrelated: "zzz",
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.rows.get("e:x1")).toEqual(amt(1000, 0, 50.5));
      expect(r.rows.get("l:y2")).toEqual(amt(0, 0, 0));
      expect(r.rows.size).toBe(2);
    }
  });

  it("rejects bad numbers, negatives, huge values and malformed names", () => {
    expect(parseGivenFields({ [givenFieldName("e:x", "A")]: "abc" }).ok).toBe(false);
    expect(parseGivenFields({ [givenFieldName("e:x", "A")]: "-5" }).ok).toBe(false);
    expect(parseGivenFields({ [givenFieldName("e:x", "A")]: "999999999" }).ok).toBe(false);
    expect(parseGivenFields({ "given:e:x:Z": "5" }).ok).toBe(false);
    expect(parseGivenFields({ "given:q:x:A": "5" }).ok).toBe(false);
    expect(parseGivenFields({ "given:e:x": "5" }).ok).toBe(false);
  });
});

describe("parseTokenLineForm", () => {
  const TODAY = "2026-12-07";
  const ok = { lineDate: "", location: " Indore ", particulars: " Cement ", requestedA: "1,000", requestedB: "", requestedP: "250.5" };

  it("accepts a line; the date defaults to the token's day", () => {
    const r = parseTokenLineForm(ok, "2026-12-08", TODAY);
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data).toEqual({ lineDate: "2026-12-08", location: "Indore", particulars: "Cement", requestedA: 1000, requestedB: 0, requestedP: 250.5 });
    }
  });

  it("needs particulars and at least one requested amount", () => {
    expect(parseTokenLineForm({ ...ok, particulars: "  " }, TODAY, TODAY).success).toBe(false);
    expect(parseTokenLineForm({ ...ok, requestedA: "", requestedB: "", requestedP: "" }, TODAY, TODAY).success).toBe(false);
    expect(parseTokenLineForm({ ...ok, requestedA: "abc" }, TODAY, TODAY).success).toBe(false);
  });

  it("rejects a bad date", () => {
    expect(parseTokenLineForm({ ...ok, lineDate: "2026-02-31" }, TODAY, TODAY).success).toBe(false);
    expect(parseTokenLineForm({ ...ok, lineDate: "2030-01-01" }, TODAY, TODAY).success).toBe(false);
  });
});

describe("parseTokenDate", () => {
  it("a good date is kept, anything else falls back to today", () => {
    expect(parseTokenDate("2026-12-01", "2026-12-07")).toBe("2026-12-01");
    expect(parseTokenDate(["2026-12-02"], "2026-12-07")).toBe("2026-12-02");
    expect(parseTokenDate("nonsense", "2026-12-07")).toBe("2026-12-07");
    expect(parseTokenDate(undefined, "2026-12-07")).toBe("2026-12-07");
    expect(parseTokenDate("2040-01-01", "2026-12-07")).toBe("2026-12-07");
  });
});
