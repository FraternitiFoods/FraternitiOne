import { describe, expect, it } from "vitest";
import { emptyForm, formFromLetter, pdfFileName, parseSalary, toLetterData, todayInIndia, validateForm, withAcceptBy, withReportingDate, type OfferLetterFormState } from "./form";

const VALID: OfferLetterFormState = {
  ...emptyForm("2026-12-10"),
  fullName: "Rahul Mangar",
  positionType: "OTHER",
  positionName: "Captain",
  city: "Bangalore",
  reportingDate: "2026-12-11",
  acceptBy: "2026-12-11",
  salary: "23,000",
  company: "shivam shyaam foods llp",
  footerAddress: "Tulsi 1st Floor, Indiranagar",
  reportingTo: ["RESTAURANT MANAGER"],
};

describe("reportingTo", () => {
  it("is required and not prefilled by Chef/Other", () => {
    expect(emptyForm("2026-12-10").reportingTo).toEqual([]);
    expect(validateForm({ ...VALID, reportingTo: [] }).reportingTo).toBeDefined();
  });
  it("keeps only known designations, in option order", () => {
    expect(toLetterData({ ...VALID, reportingTo: ["CORPORATE CHEF", "bogus", "RESTAURANT GENERAL MANAGER"] }).reportingTo).toEqual(["RESTAURANT GENERAL MANAGER", "CORPORATE CHEF"]);
  });
});

describe("validateForm", () => {
  it("accepts a complete form", () => {
    expect(validateForm(VALID)).toEqual({});
  });
  it("flags every empty required field in plain words", () => {
    const errors = validateForm({ ...emptyForm("2026-12-10"), positionType: "OTHER" });
    expect(Object.keys(errors).sort()).toEqual(["acceptBy", "city", "company", "footerAddress", "fullName", "positionName", "reportingDate", "reportingTo", "salary"]);
  });
  it("does not ask for a position name when Chef", () => {
    expect(validateForm({ ...VALID, positionType: "CHEF", positionName: "" }).positionName).toBeUndefined();
  });
  it("rejects bad salaries and too-long text", () => {
    expect(validateForm({ ...VALID, salary: "0" }).salary).toBeDefined();
    expect(validateForm({ ...VALID, salary: "12.5" }).salary).toBeDefined();
    expect(validateForm({ ...VALID, salary: "-5" }).salary).toBeDefined();
    expect(validateForm({ ...VALID, salary: "99999999" }).salary).toBeDefined();
    expect(validateForm({ ...VALID, fullName: "x".repeat(61) }).fullName).toBeDefined();
    expect(validateForm({ ...VALID, reportingDate: "2026-02-30" }).reportingDate).toBeDefined();
  });
});

describe("accept-by follows reporting date until edited", () => {
  it("follows, then stops after a manual change", () => {
    let f = withReportingDate(emptyForm("2026-12-10"), "2026-12-11");
    expect(f.acceptBy).toBe("2026-12-11");
    f = withAcceptBy(f, "2026-12-15");
    f = withReportingDate(f, "2026-12-20");
    expect(f.acceptBy).toBe("2026-12-15");
  });
});

describe("toLetterData", () => {
  it("uppercases company, trims, parses salary", () => {
    const d = toLetterData({ ...VALID, fullName: "  Rahul   Mangar ", company: " shivam  foods " });
    expect(d.fullName).toBe("Rahul Mangar");
    expect(d.company).toBe("SHIVAM FOODS");
    expect(d.salary).toBe(23000);
  });
  it("drops a stale position name when Chef", () => {
    expect(toLetterData({ ...VALID, positionType: "CHEF" }).positionName).toBe("");
  });
});

describe("formFromLetter", () => {
  it("round-trips a letter", () => {
    const data = toLetterData(VALID);
    expect(toLetterData(formFromLetter(data))).toEqual(data);
    expect(validateForm(formFromLetter(data))).toEqual({});
  });
});

describe("helpers", () => {
  it("parses salary text", () => {
    expect(parseSalary("1,25,000")).toBe(125000);
    expect(Number.isNaN(parseSalary("abc"))).toBe(true);
  });
  it("uses the India date near midnight UTC", () => {
    expect(todayInIndia(new Date("2026-12-09T20:00:00Z"))).toBe("2026-12-10");
  });
  it("builds a safe file name", () => {
    expect(pdfFileName('Rahul/Man:gar')).toBe("Offer Letter - RahulMangar.pdf");
    expect(pdfFileName("")).toBe("Offer Letter - Candidate.pdf");
  });
});
