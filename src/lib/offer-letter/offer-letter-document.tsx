import { Document, Font, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import {
  firstNameOf,
  formatIndianNumber,
  formatLetterDate,
  positionLabel,
  rupeesInWords,
  splitOrdinals,
} from "./format";
import type { OfferLetterData } from "./types";

/**
 * THE one letter template: the live preview (browser) and the downloaded PDF (server) both render this
 * component, so what HR sees is what they get. Wording is fixed text from docs/offer-letter/offer-letter-plan.md
 * section 5; only the {form values} change. Layout numbers are section 6 (points, A4).
 *
 * Assets are passed in (a URL in the browser, a file path on the server) so this file stays free of Node/fs.
 */

export type OfferLetterAssets = { letterheadSrc: string; footerFontSrc: string };

const PAGE_W = 595.44;
const PAGE_H = 841.92;
const LINE = 13.88;
/** Distance from the top of a 13.9pt Times-Roman 12pt line box to its baseline. Calibrated against the original. */
const BASELINE_OFFSET = 10.75;
const FOOTER_BASELINE_OFFSET = 10;
const FOOTER_FONT = "Carlito";

const styles = StyleSheet.create({
  page: { fontFamily: "Times-Roman", fontSize: 12, color: "#000000" },
  background: { position: "absolute", left: -14.9, top: -26.15, width: 625.1, height: 884.2 },
  line: { fontSize: 12, lineHeight: `${LINE}pt` },
  date: { position: "absolute", left: 72, top: 76.9 - BASELINE_OFFSET },
  dear: { position: "absolute", left: 72, top: 107.4 - BASELINE_OFFSET },
  body: { position: "absolute", left: 72, width: PAGE_W - 144, top: 135.0 - BASELINE_OFFSET },
  para: { fontSize: 12, lineHeight: `${LINE}pt`, marginBottom: LINE },
  bold: { fontFamily: "Times-Bold" },
  row: { flexDirection: "row", marginBottom: LINE },
  leftCol: { width: 401 - 72 },
  rightCol: { width: PAGE_W - 72 - 401 },
  footer: {
    position: "absolute",
    left: 50,
    width: PAGE_W - 100,
    // The last line sits on baseline 794.5; extra lines (long address) grow upward, never into the green band.
    bottom: PAGE_H - 794.5 - FOOTER_BASELINE_OFFSET + 11 * 0.35 + 1.9,
    textAlign: "center",
    fontFamily: FOOTER_FONT,
    fontWeight: "bold",
    fontSize: 11,
    lineHeight: "14.7pt",
  },
  sup: { fontSize: 7, verticalAlign: "super" },
});

let registeredFontSrc: string | null = null;

/** Registers Carlito Bold (Calibri-metric footer font). Safe to call on every render. */
function ensureFooterFont(src: string) {
  if (registeredFontSrc === src) return;
  Font.register({ family: FOOTER_FONT, fonts: [{ src, fontWeight: "bold" }] });
  // Never hyphenate: a long address must wrap on spaces only.
  Font.registerHyphenationCallback((word) => [word]);
  registeredFontSrc = src;
}

function Bold({ children }: { children: string }) {
  return <Text style={styles.bold}>{children}</Text>;
}

function FooterText({ text }: { text: string }) {
  return (
    <Text>
      {splitOrdinals(text).map((part, i) =>
        part.superscript ? (
          <Text key={i} style={styles.sup}>
            {part.text}
          </Text>
        ) : (
          part.text
        )
      )}
    </Text>
  );
}

export function OfferLetterDocument({ data, assets }: { data: OfferLetterData; assets: OfferLetterAssets }) {
  ensureFooterFont(assets.footerFontSrc);

  const position = positionLabel(data.positionType, data.positionName);
  const salary = formatIndianNumber(data.salary);
  const salaryWords = rupeesInWords(data.salary);
  const reportingLine =
    data.positionType === "CHEF"
      ? "You will be directly reporting to the Corporate Chef and Culinary Director, who will both be guiding and supporting you and your team in each step and when required."
      : "You will be directly reporting to the Restaurant Manager and dotted line with the Corporate Chef who will be guiding and supporting you and your team in each step and when required.";

  return (
    <Document title={`Offer Letter - ${data.fullName}`} author={data.company}>
      <Page size={{ width: PAGE_W, height: PAGE_H }} style={styles.page}>
        {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt */}
        <Image src={assets.letterheadSrc} style={styles.background} fixed />

        <Text style={[styles.line, styles.date]}>{formatLetterDate(data.letterDate)}</Text>
        <Text style={[styles.line, styles.dear]}>Dear {firstNameOf(data.fullName)},</Text>

        <View style={styles.body}>
          <Text style={styles.para}>
            {data.company} Associate is delighted to extend an offer of employment to you for the position of{" "}
            {position}. We have been impressed with your qualifications and experience, and we believe you will make a
            valuable addition and will make the outlet successful and profitable.
          </Text>

          <Text style={styles.para}>This letter outlines the general terms and conditions of your employment:</Text>

          <Text style={styles.para}>
            <Bold>Position &amp; Outlet</Bold>
          </Text>
          <Text style={styles.para}>
            <Bold>{position}</Bold> at TULSI, {data.city}
          </Text>

          <Text style={styles.para}>
            <Bold>Reporting Date</Bold>
          </Text>
          <Text style={styles.para}>The reporting date is {formatLetterDate(data.reportingDate)}.</Text>

          <Text style={styles.para}>
            <Bold>Salary</Bold>
          </Text>
          <Text style={styles.para}>
            Your Monthly salary will be INR {salary}/- ({salaryWords} only)
          </Text>

          <Text style={styles.para}>
            <Bold>Reporting Line</Bold>
          </Text>
          <Text style={styles.para}>{reportingLine}</Text>

          <Text style={styles.para}>
            In the event that you decide to resign from your position, you need to give one-month prior written notice
            in advance.
          </Text>

          <Text style={styles.para}>
            To accept this offer, please sign and return one copy of this letter by {formatLetterDate(data.acceptBy)},
            indicating your acceptance of the terms and conditions outlined herein.
          </Text>

          <Text style={styles.para}>
            <Bold>Declaration</Bold>
          </Text>
          <Text style={styles.para}>
            I have read and understood the offer letter. I herewith accept all the terms. I acknowledge that the
            information accessed during my work will be confidential. Information shall not be divulged at any point in
            time to anybody outside the organization except when required and authorized in writing during the work.
          </Text>

          <Text style={styles.para}>Warm Regards!</Text>

          <View style={styles.row}>
            <Text style={[styles.line, styles.leftCol]}>{data.company}</Text>
            <Text style={[styles.line, styles.rightCol, styles.bold]}>Authorized Signatory</Text>
          </View>
          <View style={styles.row}>
            <Text style={[styles.line, styles.leftCol]}>Acknowledged &amp; Accepted</Text>
            <Text style={[styles.line, styles.rightCol]}>{data.fullName}</Text>
          </View>
        </View>

        <View style={styles.footer}>
          <Text>{data.company}</Text>
          <FooterText text={data.footerAddress} />
        </View>
      </Page>
    </Document>
  );
}
