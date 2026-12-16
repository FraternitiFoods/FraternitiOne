/**
 * Offer Letter formatting rules (docs/offer-letter/offer-letter-plan.md section 4).
 * Pure and client-safe: used by the live preview, the PDF and the form.
 * Dates travel as "YYYY-MM-DD" strings so no timezone can shift them.
 */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-12-10" -> "10-Dec-2026". Returns "" for anything that is not a real calendar date. */
export function formatLetterDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return "";
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
    return "";
  }
  return `${String(day).padStart(2, "0")}-${MONTHS[month - 1]}-${year}`;
}

/** 120000 -> "1,20,000" (Indian grouping). */
export function formatIndianNumber(n: number): string {
  const digits = String(Math.trunc(Math.abs(n)));
  if (digits.length <= 3) return digits;
  const last3 = digits.slice(-3);
  const rest = digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${rest},${last3}`;
}

const ONES = [
  "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve",
  "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen",
];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function belowHundred(n: number): string {
  if (n < 20) return ONES[n];
  return [TENS[Math.floor(n / 10)], ONES[n % 10]].filter(Boolean).join(" ");
}

function belowThousand(n: number): string {
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  return [hundreds ? `${ONES[hundreds]} Hundred` : "", rest ? belowHundred(rest) : ""].filter(Boolean).join(" ");
}

/** 123456 -> "One Lakh Twenty Three Thousand Four Hundred Fifty Six". Whole rupees, 1 to 99,99,99,999. */
export function rupeesInWords(n: number): string {
  if (!Number.isInteger(n) || n <= 0 || n > 9_999_999_999) return "";
  const parts: string[] = [];
  let rest = n;
  const crore = Math.floor(rest / 10_000_000);
  rest %= 10_000_000;
  const lakh = Math.floor(rest / 100_000);
  rest %= 100_000;
  const thousand = Math.floor(rest / 1000);
  rest %= 1000;
  if (crore) parts.push(`${belowHundred(crore)} Crore`);
  if (lakh) parts.push(`${belowHundred(lakh)} Lakh`);
  if (thousand) parts.push(`${belowHundred(thousand)} Thousand`);
  if (rest) parts.push(belowThousand(rest));
  return parts.join(" ");
}

/** "Rahul Mangar" -> "Rahul". Used in "Dear {firstName},". */
export function firstNameOf(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] ?? "";
}

export type PositionType = "CHEF" | "OTHER";

/** Chef -> "Chef"; Other -> whatever was typed. */
export function positionLabel(type: PositionType, otherName: string): string {
  return type === "CHEF" ? "Chef" : otherName.trim();
}

export type TextPart = { text: string; superscript: boolean };

/** Splits "1st Floor, 12th Main" into plain text and superscript ordinal suffixes (st/nd/rd/th). */
export function splitOrdinals(text: string): TextPart[] {
  const parts: TextPart[] = [];
  const re = /(\d)(st|nd|rd|th)\b/g;
  let last = 0;
  for (const m of text.matchAll(re)) {
    const digitEnd = m.index + 1;
    if (digitEnd > last) parts.push({ text: text.slice(last, digitEnd), superscript: false });
    parts.push({ text: m[2], superscript: true });
    last = digitEnd + m[2].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last), superscript: false });
  return parts;
}

/** The only choices for "Reporting to". The letter lists them in the order they were selected. */
export const REPORTING_OPTIONS = ["RESTAURANT GENERAL MANAGER", "RESTAURANT MANAGER", "CORPORATE CHEF", "CULINARY DIRECTOR", "CORPORATE F&B MANAGER", "HR MANAGER"] as const;

/** Keeps only known designations, in the order they were selected, no duplicates. */
export function cleanReportingTo(list: readonly string[]): string[] {
  const known: readonly string[] = REPORTING_OPTIONS;
  return list.filter((o, i) => known.includes(o) && list.indexOf(o) === i);
}

const REPORTING_TAIL = "guiding and supporting you and your team in each step and when required.";

/**
 * The "Reporting Line" paragraph. An empty list only happens for letters saved before the field existed:
 * those keep the old Chef/Other wording so re-downloading them does not change them.
 */
export function reportingLineText(reportingTo: readonly string[], positionType: PositionType): string {
  const list = cleanReportingTo(reportingTo);
  if (list.length === 0) {
    return positionType === "CHEF"
      ? `You will be directly reporting to the Corporate Chef and Culinary Director, who will both be ${REPORTING_TAIL}`
      : `You will be directly reporting to the Restaurant Manager and dotted line with the Corporate Chef who will be ${REPORTING_TAIL}`;
  }
  const names = list.length === 1 ? list[0] : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
  const who = list.length === 1 ? "who will be" : list.length === 2 ? "who will both be" : "who will all be";
  return `You will be directly reporting to ${names}, ${who} ${REPORTING_TAIL}`;
}
