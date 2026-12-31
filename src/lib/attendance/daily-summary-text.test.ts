import { describe, expect, it } from "vitest";
import { buildSummary, type SummaryRow } from "./daily-summary-text";

const row = (over: Partial<SummaryRow> = {}): SummaryRow => ({ userName: "Ravi", siteName: "Indore", status: "COMPLETE", reviewStatus: "OK", dayType: "FULL", late: false, flags: [], inClock: "9:10 AM", outClock: "6:00 PM", workedText: "8h 50 mins", ...over });
const base = { dateKey: "2026-12-16", rows: [row()], notYet: [], offDay: false, pendingReview: 0, reviewUrl: "https://x.test/review" };

describe("buildSummary", () => {
  it("shows in, out and worked time in plain words", () => {
    const s = buildSummary(base);
    expect(s.subject).toBe("Site attendance 16 Dec 2026: 1 came, 0 did not come");
    expect(s.text).toContain("- Ravi (Indore): in 9:10 AM, out 6:00 PM, worked 8h 50 mins");
    expect(s.text).not.toContain("Did not come:");
    expect(s.text).not.toContain("review");
  });

  it("says where the hours were spent", () => {
    const s = buildSummary({ ...base, rows: [row({ breakup: { own: { name: "Indore", min: 500 }, others: [], away: 30, noSignal: 0 } })] });
    expect(s.text).toContain("worked 8h 50 mins (Indore: 8h 20 mins, Away: 30 mins)");
    expect(s.html).toContain("Indore: 8h 20 mins, Away: 30 mins");
  });

  it("tells who is still in, who forgot to check out, who is late and who is missing", () => {
    const s = buildSummary({
      ...base,
      rows: [row({ status: "OPEN", dayType: null, outClock: "", workedText: "", late: true }), row({ userName: "Asha", status: "NO_CHECKOUT", reviewStatus: "PENDING", dayType: null, outClock: "", workedText: "", flags: ["No checkout"] })],
      notYet: [{ name: "Amit", sites: ["Cuttack"] }],
      pendingReview: 2,
    });
    expect(s.text).toContain("2 came, 1 did not come, 1 came late, 1 not checked out yet.");
    expect(s.text).toContain("- Ravi (Indore): in 9:10 AM, out Not yet. Late");
    expect(s.text).toContain("- Asha (Indore): in 9:10 AM, out Did not check out");
    expect(s.text).toContain("- Amit (Cuttack)");
    expect(s.text).toContain("2 days are waiting for your review: https://x.test/review");
  });

  it("marks a day that needs checking and says why in plain words", () => {
    const s = buildSummary({ ...base, rows: [row({ reviewStatus: "PENDING", flags: ["Outside site"] })] });
    expect(s.text).toContain("Needs checking: Was away from the site");
  });

  it("does not list anyone as missing on a Sunday or holiday", () => {
    const s = buildSummary({ ...base, rows: [], notYet: [{ name: "Amit", sites: [] }], offDay: true });
    expect(s.text).not.toContain("Amit");
    expect(s.text).not.toContain("did not come");
  });

  it("escapes names in the HTML", () => {
    const s = buildSummary({ ...base, rows: [row({ userName: "<b>x</b>" })] });
    expect(s.html).toContain("&lt;b&gt;x&lt;/b&gt;");
    expect(s.html).not.toContain("<b>x</b>");
  });
});
