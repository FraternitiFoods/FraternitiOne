import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { generateTokenPdf } from "./token-pdf";
import { buildToken, type TokenRow } from "./site-expense-token-calc";

const labels = { A: "A", B: "B", P: "P" } as const;
const sections = { SITE: "Site", VENDOR_CONTRACTORS: "Vendor / Contractors", OTHER_MISC: "Other / Misc" } as const;

const row = (i: number, over: Partial<TokenRow> = {}): TokenRow => ({
  key: `e:${i}`,
  kind: "EXPENSE",
  id: String(i),
  section: "SITE",
  siteId: `s${i % 3}`,
  siteName: `Site ${i % 3}`,
  filledBy: `Person ${i % 2}`,
  date: "2026-12-07",
  location: null,
  particulars: `Civil Labour ₹ item ${i} with a rather long description to force wrapping onto more than one line of the page`,
  requested: { A: 1000 + i, B: 0, P: 0 },
  given: { A: 0, B: 0, P: 0 },
  ...over,
});

describe("generateTokenPdf", () => {
  it("makes a valid PDF for an empty day", async () => {
    const bytes = await generateTokenPdf({ date: "2026-12-07", view: buildToken([]), payLabels: labels, sectionLabels: sections });
    expect(Buffer.from(bytes.slice(0, 5)).toString("ascii")).toBe("%PDF-");
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
  });

  it("handles all three sections, odd characters and negative balances", async () => {
    const rows = [
      row(1),
      row(2, { given: { A: 5000, B: 0, P: 0 } }), // over-given: negative balance
      row(3, { key: "l:3", kind: "LINE", section: "VENDOR_CONTRACTORS", siteId: null, siteName: null, filledBy: null, location: "Indore – naka", particulars: "Cement 🧱 vendor" }),
      row(4, { key: "l:4", kind: "LINE", section: "OTHER_MISC", siteId: null, siteName: null, filledBy: null, particulars: "Tea" }),
    ];
    const bytes = await generateTokenPdf({ date: "2026-12-07", view: buildToken(rows), payLabels: { A: "Cash", B: "Bank", P: "Petty" }, sectionLabels: sections });
    expect(Buffer.from(bytes.slice(0, 5)).toString("ascii")).toBe("%PDF-");
  });

  it("flows a long token onto more pages", async () => {
    const rows = Array.from({ length: 120 }, (_, i) => row(i + 1));
    const bytes = await generateTokenPdf({ date: "2026-12-07", view: buildToken(rows), payLabels: labels, sectionLabels: sections });
    expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThan(2);
  });
});
