import { describe, expect, it } from "vitest";
import { buildSummary } from "./daily-summary-text";

const row = (over: Partial<{ userName: string; siteName: string; late: boolean; flags: string[] }> = {}) => ({ userName: "Ravi", siteName: "Indore", late: false, flags: [], ...over });

describe("buildSummary", () => {
  it("says all clear when nobody is flagged or missing", () => {
    const s = buildSummary({ dateKey: "2026-12-16", rows: [row()], notYet: [], offDay: false });
    expect(s.subject).toContain("sab theek");
    expect(s.text).toContain("Checked in: 1 | Not checked in: 0 | Late: 0 | Flagged: 0");
  });

  it("lists missing people and flagged rows with counts", () => {
    const s = buildSummary({
      dateKey: "2026-12-16",
      rows: [row({ late: true, flags: ["Outside site"] })],
      notYet: [{ name: "Amit", sites: ["Cuttack"] }],
      offDay: false,
    });
    expect(s.subject).toContain("1 not checked in, 1 flagged");
    expect(s.text).toContain("- Amit (Cuttack)");
    expect(s.text).toContain("- Ravi (Indore): Outside site");
    expect(s.text).toContain("Late: 1");
  });

  it("skips the not-checked-in list on a Sunday or holiday", () => {
    const s = buildSummary({ dateKey: "2026-12-13", rows: [], notYet: [{ name: "Amit", sites: [] }], offDay: true });
    expect(s.text).not.toContain("Amit");
    expect(s.text).toContain("Not checked in: 0");
  });

  it("escapes names in the HTML", () => {
    const s = buildSummary({ dateKey: "2026-12-16", rows: [row({ userName: "<b>x</b>", flags: ["Weak GPS"] })], notYet: [], offDay: false });
    expect(s.html).toContain("&lt;b&gt;x&lt;/b&gt;");
    expect(s.html).not.toContain("<b>x</b>");
  });
});
