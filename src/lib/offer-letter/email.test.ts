import { describe, expect, it } from "vitest";
import { FIXED_CC, buildOfferEmail, parseEmailList, pickFrom, resolveRecipients } from "./email";

describe("parseEmailList", () => {
  it("splits on comma, space and semicolon, lowercases and dedupes", () => {
    expect(parseEmailList("A@x.com, b@y.com; a@x.com")).toEqual({ ok: true, emails: ["a@x.com", "b@y.com"] });
  });
  it("accepts empty text", () => {
    expect(parseEmailList("  ")).toEqual({ ok: true, emails: [] });
  });
  it("fails on a bad address", () => {
    expect(parseEmailList("a@x.com, nope").ok).toBe(false);
  });
});

describe("resolveRecipients", () => {
  it("needs exactly one To", () => {
    expect(resolveRecipients("", "").ok).toBe(false);
    expect(resolveRecipients("a@x.com b@x.com", "").ok).toBe(false);
  });
  it("puts the fixed CC first, then extra CC without duplicates", () => {
    const r = resolveRecipients("ajay@x.com", "agany@gmail.com, ajay@x.com, " + FIXED_CC[0]);
    expect(r).toEqual({ ok: true, to: ["ajay@x.com"], cc: [...FIXED_CC, "agany@gmail.com"], extraCc: ["agany@gmail.com"] });
  });
  it("limits extra CC", () => {
    expect(resolveRecipients("a@x.com", "1@x.com 2@x.com 3@x.com 4@x.com 5@x.com 6@x.com").ok).toBe(false);
  });
});

describe("buildOfferEmail", () => {
  it("fills name, position and city", () => {
    const m = buildOfferEmail({ fullName: "Ajay Kumar", positionType: "OTHER", positionName: "Restaurant manager", city: "Indore" });
    expect(m.subject).toBe("Offer Letter - Ajay Kumar | Tulsi - Indore");
    expect(m.text).toContain("Dear Ajay Kumar,");
    expect(m.text).toContain("position of Restaurant manager at Tulsi – Indore");
    expect(m.text.endsWith("Warm Regards")).toBe(true);
  });
  it("uses Chef and escapes HTML, no newlines in subject", () => {
    const m = buildOfferEmail({ fullName: "A <b>\nB", positionType: "CHEF", positionName: "", city: "X" });
    expect(m.text).toContain("position of Chef");
    expect(m.html).toContain("A &lt;b&gt;");
    expect(m.subject).not.toMatch(/[\r\n]/);
  });
});

describe("pickFrom", () => {
  const hr = { name: "Human Resource", email: "HRD@fraterniti.co.in" };
  it("uses the logged-in person on live", () => {
    expect(pickFrom(hr, "tech@fraterniti.co.in", true)).toEqual({ from: "Human Resource <hrd@fraterniti.co.in>", replyTo: "hrd@fraterniti.co.in" });
  });
  it("uses the app address locally", () => {
    expect(pickFrom(hr, "tech@fraterniti.co.in", false).from).toBe("tech@fraterniti.co.in");
  });
  it("falls back when the user is not on the company domain", () => {
    expect(pickFrom({ name: "X", email: "x@gmail.com" }, "tech@fraterniti.co.in", true)).toEqual({ from: "tech@fraterniti.co.in", replyTo: "x@gmail.com" });
  });
});
