import { cleanReportingTo, formatLetterDate, type PositionType } from "./format";
import type { OfferLetterData } from "./types";

/** What the form holds while HR types. Everything is a string/boolean so half-typed values are fine. */
export type OfferLetterFormState = {
  letterDate: string;
  fullName: string;
  positionType: PositionType;
  positionName: string;
  city: string;
  reportingDate: string;
  acceptBy: string;
  /** True once HR edited "Accept by" by hand: from then on it no longer follows the reporting date. */
  acceptByEdited: boolean;
  salary: string;
  company: string;
  footerAddress: string;
  reportingTo: string[];
};

export type FormField = "reportingTo" | "letterDate" | "fullName" | "positionName" | "city" | "reportingDate" | "acceptBy" | "salary" | "company" | "footerAddress";

/** Hard limits so a pasted paragraph cannot push the letter onto a second page. */
export const FIELD_LIMITS = { fullName: 60, positionName: 40, city: 40, company: 70, footerAddress: 150 } as const;
export const MAX_SALARY = 9_999_999;

/** Today's date in India as "YYYY-MM-DD" (the server may run in UTC). */
export function todayInIndia(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function emptyForm(today: string = todayInIndia()): OfferLetterFormState {
  return {
    letterDate: today,
    fullName: "",
    positionType: "CHEF",
    positionName: "",
    city: "",
    reportingDate: "",
    acceptBy: "",
    acceptByEdited: false,
    salary: "",
    company: "",
    footerAddress: "",
    reportingTo: [],
  };
}

/** Opens a saved letter in the form (Accept by is treated as hand-set so it does not jump around). */
export function formFromLetter(d: OfferLetterData): OfferLetterFormState {
  return {
    letterDate: d.letterDate,
    fullName: d.fullName,
    positionType: d.positionType,
    positionName: d.positionName,
    city: d.city,
    reportingDate: d.reportingDate,
    acceptBy: d.acceptBy,
    acceptByEdited: true,
    salary: String(d.salary),
    company: d.company,
    footerAddress: d.footerAddress,
    reportingTo: d.reportingTo,
  };
}

/** Salary box: digits only (commas and spaces typed by HR are ignored). */
export function parseSalary(text: string): number {
  const digits = text.replace(/[,\s]/g, "");
  return /^\d+$/.test(digits) ? Number(digits) : NaN;
}

/** Collapses runs of spaces/newlines and trims: the letter is one-line fields. */
export function cleanText(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** Changing the reporting date moves "Accept by" along until HR sets Accept by themselves. */
export function withReportingDate(form: OfferLetterFormState, reportingDate: string): OfferLetterFormState {
  return { ...form, reportingDate, acceptBy: form.acceptByEdited ? form.acceptBy : reportingDate };
}

export function withAcceptBy(form: OfferLetterFormState, acceptBy: string): OfferLetterFormState {
  return { ...form, acceptBy, acceptByEdited: true };
}

/** Plain-English problems, one per field. Empty object = ready to download. */
export function validateForm(form: OfferLetterFormState): Partial<Record<FormField, string>> {
  const errors: Partial<Record<FormField, string>> = {};
  if (!formatLetterDate(form.letterDate)) errors.letterDate = "Please pick the letter date.";
  if (!cleanText(form.fullName)) errors.fullName = "Please type the candidate's full name.";
  else if (cleanText(form.fullName).length > FIELD_LIMITS.fullName) errors.fullName = `Name is too long (maximum ${FIELD_LIMITS.fullName} letters).`;
  if (form.positionType === "OTHER") {
    if (!cleanText(form.positionName)) errors.positionName = "Please type the position name.";
    else if (cleanText(form.positionName).length > FIELD_LIMITS.positionName) errors.positionName = `Position is too long (maximum ${FIELD_LIMITS.positionName} letters).`;
  }
  if (cleanReportingTo(form.reportingTo).length === 0) errors.reportingTo = "Please choose who the candidate reports to.";
  if (!cleanText(form.city)) errors.city = "Please type the outlet city.";
  else if (cleanText(form.city).length > FIELD_LIMITS.city) errors.city = `City is too long (maximum ${FIELD_LIMITS.city} letters).`;
  if (!formatLetterDate(form.reportingDate)) errors.reportingDate = "Please pick the reporting date.";
  if (!formatLetterDate(form.acceptBy)) errors.acceptBy = "Please pick the accept-by date.";
  const salary = parseSalary(form.salary);
  if (!Number.isInteger(salary) || salary <= 0) errors.salary = "Please type the monthly salary in rupees, numbers only.";
  else if (salary > MAX_SALARY) errors.salary = "Salary is too large. Please check the number.";
  if (!cleanText(form.company)) errors.company = "Please type the company name.";
  else if (cleanText(form.company).length > FIELD_LIMITS.company) errors.company = `Company name is too long (maximum ${FIELD_LIMITS.company} letters).`;
  if (!cleanText(form.footerAddress)) errors.footerAddress = "Please type the footer address.";
  else if (cleanText(form.footerAddress).length > FIELD_LIMITS.footerAddress) errors.footerAddress = `Address is too long (maximum ${FIELD_LIMITS.footerAddress} letters).`;
  return errors;
}

/** Form -> letter data (trimmed, company in UPPERCASE). Valid input is assumed for a download; the preview tolerates blanks. */
export function toLetterData(form: OfferLetterFormState): OfferLetterData {
  const salary = parseSalary(form.salary);
  return {
    letterDate: form.letterDate,
    fullName: cleanText(form.fullName),
    positionType: form.positionType,
    positionName: form.positionType === "OTHER" ? cleanText(form.positionName) : "",
    city: cleanText(form.city),
    reportingDate: form.reportingDate,
    acceptBy: form.acceptBy,
    salary: Number.isInteger(salary) ? salary : 0,
    company: cleanText(form.company).toUpperCase(),
    footerAddress: cleanText(form.footerAddress),
    reportingTo: cleanReportingTo(form.reportingTo),
  };
}

/** "Offer Letter - Rahul Mangar.pdf", safe for any file system. */
export function pdfFileName(fullName: string): string {
  const safe = cleanText(fullName).replace(/[\\/:*?"<>|]/g, "");
  return `Offer Letter - ${safe || "Candidate"}.pdf`;
}
