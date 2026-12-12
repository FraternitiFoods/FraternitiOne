/**
 * Writes a sample offer letter PDF (Rahul data by default) so it can be compared with the original.
 * Usage: npx tsx scripts/offer-letter-sample.tsx [out.pdf] [chef|long]
 * No database, no network.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { renderToBuffer } from "@react-pdf/renderer";
import React from "react";
import { SAMPLE_OFFER_LETTER, type OfferLetterData } from "../src/lib/offer-letter/types";

const out = resolve(process.argv[2] ?? "docs/offer-letter/sample-rahul.pdf");
const variant = process.argv[3];

let data: OfferLetterData = SAMPLE_OFFER_LETTER;
if (variant === "chef") data = { ...data, positionType: "CHEF", positionName: "" };
if (variant === "long") {
  data = {
    ...data,
    fullName: "Venkatasubramanian Ramachandran Iyer",
    company: "SHIVAM SHYAAM HOSPITALITY AND FOOD SERVICES PRIVATE LIMITED",
    salary: 125000,
    city: "Thiruvananthapuram",
    positionType: "OTHER",
    positionName: "Assistant Restaurant Operations Manager",
    footerAddress:
      "Tulsi 1st Floor, 608, 12th Main Rd, 7th Cross, HAL 2nd Stage, Indiranagar, Bengaluru, Karnataka 560038, India",
  };
}

const assets = {
  letterheadSrc: "public/offer-letter/tulsi-letterhead.jpg",
  footerFontSrc: "public/offer-letter/Carlito-Bold.ttf",
};

async function main() {
  // tsx compiles JSX with the classic runtime (tsconfig says "preserve"), so give it a global React.
  (globalThis as { React?: typeof React }).React = React;
  const { OfferLetterDocument } = await import("../src/lib/offer-letter/offer-letter-document");
  const buffer = await renderToBuffer(<OfferLetterDocument data={data} assets={assets} />);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, buffer);
  console.log(`Wrote ${out} (${buffer.length} bytes)`);
}
void main();
