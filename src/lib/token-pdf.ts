import "server-only";

import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { toWinAnsiSafe, wrapText } from "@/lib/pdf-utils";
import {
  PAY_COLS,
  type Amounts,
  type PayCol,
  type TokenRow,
  type TokenSection,
  type TokenView,
  type Totals,
} from "@/lib/site-expense-token-calc";

/**
 * One day's Token as a landscape A4 PDF (handoff section 11: "a print-friendly
 * / PDF view of one day's token ... shared with management"). Generated on
 * demand from the same TokenView the page shows, so the two never disagree.
 * Pay Type labels and section names are passed in (they are configurable),
 * nothing here knows what A / B / P mean.
 */

const PAGE_W = 841.89;
const PAGE_H = 595.28;
const MARGIN = 36;
const W = PAGE_W - MARGIN * 2;

const NUM_W = 64;
const BAL_W = 76;
const NAME_W = W - NUM_W * 6 - BAL_W;
const FONT_SIZE = 8.5;
const LINE_H = 11;

export type TokenPdfInput = {
  /** YYYY-MM-DD */
  date: string;
  view: TokenView;
  payLabels: Record<PayCol, string>;
  sectionLabels: Record<TokenSection, string>;
};

const fmt = (n: number): string =>
  n === 0 ? "-" : new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2, minimumFractionDigits: 0 }).format(n);

function longDate(date: string): string {
  return new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "2-digit", month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${date}T00:00:00.000Z`)
  );
}

export async function generateTokenPdf(input: TokenPdfInput): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const safe = toWinAnsiSafe;
  const grey = rgb(0.45, 0.45, 0.45);
  const light = rgb(0.93, 0.93, 0.93);
  const dark = rgb(0.1, 0.1, 0.1);

  let page: PDFPage = doc.addPage([PAGE_W, PAGE_H]);
  let y = PAGE_H - MARGIN;

  const text = (s: string, x: number, yy: number, f: PDFFont = font, size = FONT_SIZE, color = dark) =>
    page.drawText(safe(s), { x, y: yy, size, font: f, color });
  const right = (s: string, xRight: number, yy: number, f: PDFFont = font, size = FONT_SIZE, color = dark) => {
    const t = safe(s);
    page.drawText(t, { x: xRight - f.widthOfTextAtSize(t, size), y: yy, size, font: f, color });
  };
  const rule = (yy: number, color = rgb(0.8, 0.8, 0.8)) =>
    page.drawLine({ start: { x: MARGIN, y: yy }, end: { x: MARGIN + W, y: yy }, thickness: 0.5, color });

  const numX = (i: number) => MARGIN + NAME_W + NUM_W * (i + 1); // right edge of numeric column i (0..5)
  const balX = MARGIN + W;

  const drawAmounts = (req: Amounts, given: Amounts, balance: number, f: PDFFont, color = dark) => {
    PAY_COLS.forEach((c, i) => right(fmt(req[c]), numX(i), y, f, FONT_SIZE, color));
    PAY_COLS.forEach((c, i) => right(fmt(given[c]), numX(i + 3), y, f, FONT_SIZE, color));
    right(fmt(balance), balX, y, f, FONT_SIZE, balance < 0 ? rgb(0.75, 0.1, 0.1) : color);
  };

  const newPage = () => {
    page = doc.addPage([PAGE_W, PAGE_H]);
    y = PAGE_H - MARGIN;
    text(`Token ${longDate(input.date)} (continued)`, MARGIN, y, bold, 10);
    y -= 22;
  };
  const ensure = (h: number) => {
    if (y - h < MARGIN + 24) newPage();
  };

  // Title block.
  text("Site Expense Token", MARGIN, y, bold, 16);
  y -= 18;
  text(longDate(input.date), MARGIN, y, font, 11, grey);
  y -= 24;

  const columnHeader = () => {
    const l = input.payLabels;
    page.drawRectangle({ x: MARGIN, y: y - 3, width: W, height: 24, color: light });
    text("Particulars", MARGIN + 4, y + 8, bold, FONT_SIZE);
    text("Requested", numX(0) - NUM_W + 4, y + 12, bold, 7.5, grey);
    text("Given", numX(3) - NUM_W + 4, y + 12, bold, 7.5, grey);
    PAY_COLS.forEach((c, i) => right(l[c], numX(i), y, bold));
    PAY_COLS.forEach((c, i) => right(l[c], numX(i + 3), y, bold));
    right("Balance", balX, y, bold);
    y -= 18;
  };

  const drawTotalsRow = (label: string, t: Totals, strong: boolean, indent = 0) => {
    ensure(LINE_H + 4);
    const f = strong ? bold : font;
    text(label, MARGIN + 4 + indent, y, f, FONT_SIZE);
    drawAmounts(t.requested, t.given, t.balance, f);
    y -= LINE_H + 2;
  };

  const drawRow = (r: TokenRow, indent: number, showSiteInLocation: boolean) => {
    const label = [r.particulars, showSiteInLocation && r.siteName ? `(${r.siteName})` : r.location ? `(${r.location})` : ""]
      .filter(Boolean)
      .join(" ");
    const lines = wrapText(safe(label), font, FONT_SIZE, NAME_W - 8 - indent);
    ensure(LINE_H * lines.length + 3);
    lines.forEach((ln, i) => text(ln, MARGIN + 4 + indent, y - i * LINE_H, font, FONT_SIZE));
    const bal = r.requested.A + r.requested.B + r.requested.P - (r.given.A + r.given.B + r.given.P);
    drawAmounts(r.requested, r.given, Math.round(bal * 100) / 100, font);
    y -= LINE_H * lines.length + 2;
  };

  for (const section of input.view.sections) {
    ensure(70);
    page.drawRectangle({ x: MARGIN, y: y - 4, width: W, height: 18, color: rgb(0.16, 0.2, 0.3) });
    text(input.sectionLabels[section.section], MARGIN + 6, y + 1, bold, 10, rgb(1, 1, 1));
    y -= 26;
    columnHeader();

    if (section.rows.length === 0) {
      text("No entries.", MARGIN + 4, y, font, FONT_SIZE, grey);
      y -= LINE_H + 4;
    } else if (section.section === "SITE") {
      for (const g of section.siteGroups) {
        ensure(LINE_H * 3);
        drawTotalsRow(g.siteName, g.totals, true);
        for (const p of g.people) {
          ensure(LINE_H * 2);
          drawTotalsRow(p.name, p.totals, false, 10);
          for (const r of p.rows) drawRow(r, 22, false);
        }
        rule(y + 4);
        y -= 4;
      }
    } else {
      for (const r of section.rows) drawRow(r, 0, true);
    }

    rule(y + 6, rgb(0.4, 0.4, 0.4));
    y -= 2;
    drawTotalsRow(`${input.sectionLabels[section.section]} total`, section.totals, true);
    y -= 12;
  }

  // Grand total.
  ensure(60);
  page.drawRectangle({ x: MARGIN, y: y - 6, width: W, height: 36, color: light });
  text("Grand total", MARGIN + 6, y + 14, bold, 11);
  PAY_COLS.forEach((c, i) => {
    right(input.payLabels[c], numX(i), y + 14, bold, 7.5, grey);
    right(input.payLabels[c], numX(i + 3), y + 14, bold, 7.5, grey);
  });
  right("Balance", balX, y + 14, bold, 7.5, grey);
  drawAmounts(input.view.grand.requested, input.view.grand.given, input.view.grand.balance, bold);
  y -= 40;
  text(
    `Requested ${fmt(input.view.grand.requestedTotal)}   Given ${fmt(input.view.grand.givenTotal)}   Balance ${fmt(input.view.grand.balance)}`,
    MARGIN + 6,
    y + 10,
    font,
    9,
    grey
  );

  // Page numbers.
  const pages = doc.getPages();
  pages.forEach((p, i) => {
    const label = safe(`Page ${i + 1} of ${pages.length}`);
    p.drawText(label, { x: PAGE_W - MARGIN - font.widthOfTextAtSize(label, 8), y: 18, size: 8, font, color: grey });
  });

  return doc.save();
}
