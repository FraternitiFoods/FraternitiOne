import { describe, expect, it } from "vitest";
import { reportingLineText } from "./format";
import {
  firstNameOf,
  formatIndianNumber,
  formatLetterDate,
  positionLabel,
  rupeesInWords,
  splitOrdinals,
} from "./format";

describe("formatLetterDate", () => {
  it("formats as DD-Mon-YYYY", () => {
    expect(formatLetterDate("2026-12-10")).toBe("10-Dec-2026");
    expect(formatLetterDate("2026-01-05")).toBe("05-Jan-2026");
  });
  it("returns empty for invalid or impossible dates", () => {
    expect(formatLetterDate("")).toBe("");
    expect(formatLetterDate("2026-02-30")).toBe("");
    expect(formatLetterDate("10-12-2026")).toBe("");
  });
});

describe("formatIndianNumber", () => {
  it("groups the Indian way", () => {
    expect(formatIndianNumber(23000)).toBe("23,000");
    expect(formatIndianNumber(125000)).toBe("1,25,000");
    expect(formatIndianNumber(12345678)).toBe("1,23,45,678");
    expect(formatIndianNumber(999)).toBe("999");
  });
});

describe("rupeesInWords", () => {
  it("writes Indian words", () => {
    expect(rupeesInWords(23000)).toBe("Twenty Three Thousand");
    expect(rupeesInWords(125000)).toBe("One Lakh Twenty Five Thousand");
    expect(rupeesInWords(10000000)).toBe("One Crore");
    expect(rupeesInWords(12345678)).toBe("One Crore Twenty Three Lakh Forty Five Thousand Six Hundred Seventy Eight");
    expect(rupeesInWords(100)).toBe("One Hundred");
    expect(rupeesInWords(1)).toBe("One");
  });
  it("rejects zero, negatives and fractions", () => {
    expect(rupeesInWords(0)).toBe("");
    expect(rupeesInWords(-5)).toBe("");
    expect(rupeesInWords(10.5)).toBe("");
  });
});

describe("names and positions", () => {
  it("takes the first word as first name", () => {
    expect(firstNameOf("  Rahul   Mangar ")).toBe("Rahul");
    expect(firstNameOf("")).toBe("");
  });
  it("maps position type", () => {
    expect(positionLabel("CHEF", "ignored")).toBe("Chef");
    expect(positionLabel("OTHER", " Captain ")).toBe("Captain");
  });
});

describe("splitOrdinals", () => {
  it("superscripts ordinal suffixes only after digits", () => {
    expect(splitOrdinals("Tulsi 1st Floor, 12th Main")).toEqual([
      { text: "Tulsi 1", superscript: false },
      { text: "st", superscript: true },
      { text: " Floor, 12", superscript: false },
      { text: "th", superscript: true },
      { text: " Main", superscript: false },
    ]);
    expect(splitOrdinals("Stall 5, First Street")).toEqual([{ text: "Stall 5, First Street", superscript: false }]);
  });
});

describe("reportingLineText", () => {
  it("one, two and three designations", () => {
    expect(reportingLineText(["CORPORATE CHEF"], "CHEF")).toContain("reporting to CORPORATE CHEF, who will be guiding");
    expect(reportingLineText(["RESTAURANT MANAGER", "CORPORATE CHEF"], "OTHER")).toContain("to RESTAURANT MANAGER and CORPORATE CHEF, who will both be guiding");
    expect(reportingLineText(["CORPORATE CHEF", "RESTAURANT GENERAL MANAGER", "RESTAURANT MANAGER"], "OTHER")).toContain(
      "to RESTAURANT GENERAL MANAGER, RESTAURANT MANAGER and CORPORATE CHEF, who will all be guiding",
    );
  });
  it("old letters (empty list) keep the old Chef/Other wording", () => {
    expect(reportingLineText([], "CHEF")).toContain("Corporate Chef and Culinary Director");
    expect(reportingLineText([], "OTHER")).toContain("dotted line");
  });
});
