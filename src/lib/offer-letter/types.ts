import type { PositionType } from "./format";

/** Everything the letter needs. Dates are "YYYY-MM-DD"; salary is whole rupees. */
export type OfferLetterData = {
  letterDate: string;
  fullName: string;
  positionType: PositionType;
  /** Only used when positionType is OTHER. */
  positionName: string;
  city: string;
  reportingDate: string;
  acceptBy: string;
  salary: number;
  /** Stored in UPPERCASE. */
  company: string;
  footerAddress: string;
  /** Designations the candidate reports to; empty only on old letters. */
  reportingTo: string[];
};

/** The sample from the original letter (plan section 10), with the plan's wording fixes applied. */
export const SAMPLE_OFFER_LETTER: OfferLetterData = {
  letterDate: "2026-12-10",
  fullName: "Rahul Mangar",
  positionType: "OTHER",
  positionName: "Captain",
  city: "Bangalore",
  reportingDate: "2026-12-11",
  acceptBy: "2026-12-11",
  salary: 23000,
  company: "SHIVAM SHYAAM FOODS LLP",
  footerAddress: "Tulsi 1st Floor, 608, 12th Main Rd, 7th Cross, HAL 2nd Stage, Indiranagar, Bengaluru, Karnataka",
  reportingTo: ["RESTAURANT MANAGER", "CORPORATE CHEF"],
};
