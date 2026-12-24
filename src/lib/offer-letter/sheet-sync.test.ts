import { describe, expect, it } from "vitest";
import { offerSheetRow } from "./sheet-sync";
import { SAMPLE_OFFER_LETTER } from "./types";

const base = { id: "abc", data: SAMPLE_OFFER_LETTER, createdByName: "HR", sentTo: null, sentByName: null, sentAt: null };

describe("offerSheetRow", () => {
  it("builds 15 columns with the id last and salary as a number", () => {
    const row = offerSheetRow(base);
    expect(row).toHaveLength(15);
    expect(row[0]).toBe("10-Dec-2026");
    expect(row[2]).toBe("Captain");
    expect(row[6]).toBe(23000);
    expect(row.slice(11, 14)).toEqual(["", "", ""]);
    expect(row[14]).toBe("abc");
  });

  it("shows Chef as the position and fills the sent columns", () => {
    const row = offerSheetRow({ ...base, data: { ...SAMPLE_OFFER_LETTER, positionType: "CHEF", positionName: "" }, sentTo: "a@b.com", sentByName: "HR", sentAt: new Date("2026-12-10T05:00:00Z") });
    expect(row[2]).toBe("Chef");
    expect(row[11]).toBe("a@b.com");
    expect(row[12]).toContain("10:30");
  });
});
