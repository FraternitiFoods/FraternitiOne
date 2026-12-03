import { describe, expect, it } from "vitest";
import {
  buildOutletId,
  buildUniqueId,
  formatCategoryVendorCode,
  formatVendorCode,
  makeCategoryCode,
  parseCategoryVendorCode,
  parseVendorCodeNumber,
  splitOutlet,
  vKey,
} from "./site-ids";

describe("splitOutlet", () => {
  it("takes a known first word as the brand", () => {
    expect(splitOutlet("TULSI Ayodhya")).toEqual({ brand: "TULSI", location: "AYODHYA" });
    expect(splitOutlet("Pavitra Vadodara")).toEqual({ brand: "PAVITRA", location: "VADODARA" });
  });
  it("uses MAIN when only the brand is given", () => {
    expect(splitOutlet("Blinkk")).toEqual({ brand: "BLINKK", location: "MAIN" });
  });
  it("defaults the brand to TULSI for an unknown first word", () => {
    expect(splitOutlet("Mumbai Andheri")).toEqual({ brand: "TULSI", location: "MUMBAI ANDHERI" });
  });
});

describe("buildOutletId", () => {
  it("is BRAND-LOCATION in full", () => {
    expect(buildOutletId("TULSI", "Agra", new Set())).toBe("TULSI-AGRA");
    expect(buildOutletId("TULSI", "New Delhi", new Set())).toBe("TULSI-NEW-DELHI");
  });
  it("appends -2, -3 on collision and never reuses", () => {
    const used = new Set(["TULSI-AGRA", "TULSI-AGRA-2"]);
    expect(buildOutletId("TULSI", "Agra", used)).toBe("TULSI-AGRA-3");
  });
  it("rejects an empty id", () => {
    expect(() => buildOutletId("", "", new Set())).toThrow();
  });
});

describe("makeCategoryCode", () => {
  it("uses the sheet's fixed codes", () => {
    expect(makeCategoryCode("Glassware", new Set())).toBe("GLS");
    expect(makeCategoryCode("FOH & Bar", new Set())).toBe("FOH");
    expect(makeCategoryCode("POS & Printers", new Set())).toBe("POS");
    expect(makeCategoryCode("AC", new Set())).toBe("ACN");
  });
  it("generates a free 3-letter code for a new category", () => {
    const code = makeCategoryCode("Signage", new Set());
    expect(code).toMatch(/^[A-Z0-9]{3}$/);
    expect(makeCategoryCode("Signage", new Set([code]))).not.toBe(code);
  });
  it("does not hand out a fixed code that is already used", () => {
    expect(makeCategoryCode("Glassware", new Set(["GLS"]))).not.toBe("GLS");
  });
});

describe("vendor codes", () => {
  it("formats and parses", () => {
    expect(formatVendorCode(7)).toBe("V007");
    expect(parseVendorCodeNumber("V012")).toBe(12);
    expect(parseVendorCodeNumber("x")).toBeNull();
    expect(formatCategoryVendorCode("GLS", 3)).toBe("GLS-03");
    expect(parseCategoryVendorCode("gls-03")).toEqual(["GLS", 3]);
    expect(parseCategoryVendorCode("nope")).toBeNull();
  });
  it("builds the unique id", () => {
    expect(buildUniqueId("TULSI-AYODHYA", "GLS-01")).toBe("TULSI-AYODHYA-GLS-01");
  });
  it("vKey ignores bracketed notes and punctuation", () => {
    expect(vKey("Salim Bhai (Mohali/Noida)")).toBe("salim bhai");
  });
});
