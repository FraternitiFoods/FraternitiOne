import { describe, expect, it } from "vitest";
import { canEditMarkDate, editableDateKeys, isMark, parseWorkerInput, sameWorker, summarize } from "./workers";

describe("worker input", () => {
  it("accepts name + trade, contractor optional", () => {
    expect(parseWorkerInput({ name: "  Ramu  ", trade: "mistri", contractor: "" })).toEqual({ ok: true, data: { name: "Ramu", trade: "mistri", contractor: null } });
    const r = parseWorkerInput({ name: "Shyam", trade: "helper", contractor: " Gupta & Sons " });
    expect(r.ok && r.data.contractor).toBe("Gupta & Sons");
  });
  it("rejects empty name, unknown trade, long text", () => {
    expect(parseWorkerInput({ name: " ", trade: "mistri" }).ok).toBe(false);
    expect(parseWorkerInput({ name: "A", trade: "driver" }).ok).toBe(false);
    expect(parseWorkerInput({ name: "A".repeat(61), trade: "mistri" }).ok).toBe(false);
  });
  it("spots the same person typed twice", () => {
    expect(sameWorker({ name: "Ramu  Kumar", trade: "mistri" }, { name: "ramu kumar", trade: "mistri" })).toBe(true);
    expect(sameWorker({ name: "Ramu", trade: "mistri" }, { name: "Ramu", trade: "helper" })).toBe(false);
  });
});

describe("mark dates and summary", () => {
  const now = new Date("2026-12-16T20:00:00Z"); // 01:30 IST on 17th
  it("today and yesterday are IST dates, not UTC", () => {
    expect(editableDateKeys(now)).toEqual({ today: "2026-12-17", yesterday: "2026-12-16" });
  });
  it("supervisor: today and yesterday only; admin: any date", () => {
    expect(canEditMarkDate("SITE_SUPERVISOR", "2026-12-17", now)).toBe(true);
    expect(canEditMarkDate("SITE_SUPERVISOR", "2026-12-16", now)).toBe(true);
    expect(canEditMarkDate("SITE_SUPERVISOR", "2026-12-15", now)).toBe(false);
    expect(canEditMarkDate("SITE_SUPERVISOR", "2026-12-18", now)).toBe(false);
    expect(canEditMarkDate("ADMIN", "2026-01-01", now)).toBe(true);
  });
  it("summarises and validates marks", () => {
    expect(summarize(["PRESENT", "PRESENT", "HALF", "ABSENT", undefined])).toEqual({ present: 2, half: 1, absent: 1, unmarked: 1 });
    expect(isMark("PRESENT") && !isMark("LEAVE")).toBe(true);
  });
});
