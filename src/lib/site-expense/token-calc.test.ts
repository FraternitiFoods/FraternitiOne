import { describe, expect, it } from "vitest";
import {
  allocateRowGiven,
  buildTokenDay,
  buildTrackerDay,
  changePayType,
  changeTokenDate,
  tokenAmount,
  tokenDays,
  tokenStatus,
  validateTokenPaid,
} from "./token-calc";
import { makeEntry, tick } from "./test-fixtures";

const names = (id: string | null) => (id === "s2" ? "Beta Site" : id === "s1" ? "Alpha Site" : "Multiple");
const DAY = "2026-12-07";
const tokened = (over = {}) =>
  makeEntry({ payType: "A", tokenDate: DAY, tokenSection: "SITE", amountPaid: 1000, ...over });

describe("token: pay type, date, remove", () => {
  it("choosing a pay type fills the token date with today and the Site section", () => {
    const r = changePayType(makeEntry(), "A", "2026-12-07");
    expect(r).toEqual({ ok: true, payType: "A", tokenDate: "2026-12-07", tokenSection: "SITE" });
  });
  it("keeps an existing date / section", () => {
    const r = changePayType(makeEntry({ tokenDate: "2026-12-09", tokenSection: "OTHER_MISC" }), "B", "2026-12-07");
    expect(r).toMatchObject({ tokenDate: "2026-12-09", tokenSection: "OTHER_MISC" });
  });
  it("needs amount > 0", () => {
    expect(changePayType(makeEntry({ amountPaid: 0 }), "A", DAY).ok).toBe(false);
  });
  it("clearing the pay type clears date and section, so the line leaves that day", () => {
    const e = tokened();
    const r = changePayType(e, null, DAY);
    expect(r).toEqual({ ok: true, payType: null, tokenDate: null, tokenSection: null });
    expect(buildTokenDay([{ ...e, payType: null, tokenDate: null, tokenSection: null }], DAY, names).askedTotal).toBe(0);
  });
  it("cannot clear the pay type while money was given", () => {
    expect(changePayType(tokened({ tokenPaid: 100 }), null, DAY).ok).toBe(false);
  });
  it("changing the token date moves the line to the other day", () => {
    const e = tokened();
    const moved = changeTokenDate(e, "2026-12-08", DAY);
    expect(moved).toEqual({ ok: true, tokenDate: "2026-12-08" });
    const after = { ...e, tokenDate: "2026-12-08" };
    expect(buildTokenDay([after], DAY, names).askedTotal).toBe(0);
    expect(buildTokenDay([after], "2026-12-08", names).askedTotal).toBe(1000);
    expect(changeTokenDate(makeEntry(), "2026-12-08", DAY).ok).toBe(false);
  });
  it("Token Paid is 0..amountPaid", () => {
    const e = tokened();
    expect(validateTokenPaid(e, 1000)).toBeNull();
    expect(validateTokenPaid(e, 1000.01)).not.toBeNull();
    expect(validateTokenPaid(makeEntry(), 10)).not.toBeNull();
  });
});

describe("token amount and status", () => {
  it("purchase entries ask only for paid - received", () => {
    expect(tokenAmount({ amountPaid: 5000, amountReceived: 3000, purchaseRef: "OP-0001" })).toBe(2000);
    expect(tokenAmount({ amountPaid: 5000, amountReceived: 3000, purchaseRef: null })).toBe(5000);
  });
  it("status: nothing given = Pending, balance left = Partial, else Paid", () => {
    expect(tokenStatus(100000, 0)).toBe("PENDING");
    expect(tokenStatus(100000, 40000)).toBe("PARTIAL");
    expect(tokenStatus(100000, 100000)).toBe("PAID");
  });
});

describe("token day", () => {
  const list = [
    tokened({ id: "a", siteId: "s1", categoryText: "Paint Material", amountPaid: 1000, filledBy: "Ravi", ticks: [] }),
    tokened({ id: "b", siteId: "s1", payType: "B", categoryText: "Tiles", amountPaid: 500, filledBy: "Sonu", tokenPaid: 200 }),
    tokened({ id: "c", siteId: "s2", categoryText: "Cement", amountPaid: 300 }),
    tokened({ id: "d", siteId: "s2", tokenSection: "VENDOR_CONTRACTOR", payType: "P", categoryText: "Vendor X", amountPaid: 4000, tokenPaid: 4000 }),
    tokened({ id: "e", siteId: "s1", tokenSection: "OTHER_MISC", categoryText: "Misc", amountPaid: 250, ticks: [tick()] }),
    tokened({ id: "x", tokenDate: "2026-12-01" }),
    tokened({ id: "y", deleted: true }),
    makeEntry({ id: "z" }),
  ];
  const day = buildTokenDay(list, DAY, names);
  const sec = (s: string) => day.sections.find((x) => x.section === s)!;

  it("Site section: one row per site with filler names, entry lines and A/B/P totals", () => {
    const rows = sec("SITE").rows;
    expect(rows.map((r) => r.siteName)).toEqual(["Alpha Site", "Beta Site"]);
    const alpha = rows[0];
    expect(alpha.fillers).toEqual(["Ravi", "Sonu"]);
    expect(alpha.lines).toEqual(["Paint Material-1000 (A)", "Tiles-500 (B)"]);
    expect(alpha.asked).toEqual({ A: 1000, B: 500, P: 0 });
    expect(alpha.given).toEqual({ A: 0, B: 200, P: 0 });
    expect(alpha.balance).toBe(1300);
    expect(alpha.status).toBe("PARTIAL");
  });
  it("Vendor / Contractor and Other rows are one per entry", () => {
    expect(sec("VENDOR_CONTRACTOR").rows).toHaveLength(1);
    expect(sec("VENDOR_CONTRACTOR").rows[0]).toMatchObject({ key: "E:d", status: "PAID", balance: 0 });
    expect(sec("OTHER_MISC").rows).toHaveLength(1);
  });
  it("other days, deleted entries and entries without a pay type stay off; approval does not matter", () => {
    expect(day.askedTotal).toBe(1000 + 500 + 300 + 4000 + 250);
    expect(sec("OTHER_MISC").askedTotal).toBe(250); // ticked or not, it is there
  });
  it("totals per section and grand totals", () => {
    expect(sec("SITE").askedTotal).toBe(1800);
    expect(day.asked).toEqual({ A: 1000 + 300 + 250, B: 500, P: 4000 });
    expect(day.givenTotal).toBe(4200);
    expect(day.balance).toBe(day.askedTotal - day.givenTotal);
  });
  it("deleting an entry removes its line from the token at once", () => {
    const withoutA = list.map((e) => (e.id === "a" ? { ...e, deleted: true } : e));
    const d2 = buildTokenDay(withoutA, DAY, names);
    expect(d2.sections[0].rows[0].lines).toEqual(["Tiles-500 (B)"]);
  });
  it("lists the days that have a token, newest first", () => {
    expect(tokenDays(list)).toEqual([DAY, "2026-12-01"]);
  });
});

describe("Given typed on a row stays consistent with per-entry Token Paid", () => {
  const day = buildTokenDay(
    [tokened({ id: "a", amountPaid: 1000 }), tokened({ id: "b", amountPaid: 500 }), tokened({ id: "c", payType: "B", amountPaid: 70 })],
    DAY,
    names
  );
  const refs = day.sections[0].rows[0].lineRefs;
  it("spreads the typed total over that type's entries in order", () => {
    const r = allocateRowGiven(refs, "A", 1200);
    expect(r).toEqual({ ok: true, paid: { a: 1000, b: 200 } });
  });
  it("rejects more than was asked in that column", () => {
    expect(allocateRowGiven(refs, "A", 1500.01).ok).toBe(false);
    expect(allocateRowGiven(refs, "B", 70).ok).toBe(true);
  });
});

describe("tracker", () => {
  const day = buildTokenDay(
    [
      tokened({ id: "a", amountPaid: 1000, tokenPaid: 1000 }),
      tokened({ id: "b", siteId: "s2", amountPaid: 500, tokenPaid: 100 }),
      tokened({ id: "c", siteId: "s2", tokenSection: "OTHER_MISC", amountPaid: 50 }),
    ],
    DAY,
    names
  );
  it("counts pending / partial / paid and proof baaki; Done only when nothing is open", () => {
    const t = buildTrackerDay(day, (k) => k === "S:s1");
    expect(t).toMatchObject({ asked: 1550, given: 1100, balance: 450, pending: 1, partial: 1, paid: 1, proofMissing: 1, done: false });
  });
  it("done = no pending, partial or proof baaki", () => {
    const full = buildTokenDay([tokened({ amountPaid: 100, tokenPaid: 100 })], DAY, names);
    expect(buildTrackerDay(full, () => true).done).toBe(true);
    expect(buildTrackerDay(full, () => false).done).toBe(false);
  });
});
