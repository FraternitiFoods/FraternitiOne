import { describe, expect, it } from "vitest";
import { buildGapEmail } from "./gap-alert-text";
import { locate, placeOf, type Place } from "./places";
import { haversineM } from "./rules";
import { windowsOf } from "./settings-shape";

// 0.001 degrees of latitude is about 111 m.
const A: Place = { key: "a", name: "Site A", lat: 26.8, lng: 80.9, radiusM: 200 };
const B: Place = { key: "b", name: "Site B", lat: 26.85, lng: 80.9, radiusM: 200 };
const OFFICE: Place = { key: "place:o", name: "Head Office", lat: 26.9, lng: 80.9, radiusM: 100 };
const places = [A, B, OFFICE];
const now = new Date("2026-12-30T08:00:00Z");
const at = (last: { lat: number; lng: number } | null, over: Partial<Parameters<typeof locate>[0]> = {}) =>
  locate({ last, own: A, places, distanceM: last ? haversineM(A, last) : null, accuracyM: 10, lastPingAt: last ? now : null, checkInAt: now, now, gapMinutes: 20, ...over });
const shape = (r: ReturnType<typeof locate>) => [r.status, r.place?.name ?? null];

describe("locate", () => {
  it("names the own site, another site and an other location", () => {
    expect(shape(at(A))).toEqual(["ON_SITE", "Site A"]);
    expect(shape(at(B))).toEqual(["AT_PLACE", "Site B"]);
    expect(shape(at(OFFICE))).toEqual(["AT_PLACE", "Head Office"]);
  });
  it("an unknown place stays away, with no name", () => {
    expect(shape(at({ lat: 26.82, lng: 80.9 }))).toEqual(["AWAY", null]);
  });
  it("the GPS-error allowance counts for the own site only", () => {
    expect(shape(at({ lat: 26.802, lng: 80.9 }, { accuracyM: 60 }))).toEqual(["ON_SITE", "Site A"]);
    expect(shape(at({ lat: 26.852, lng: 80.9 }, { accuracyM: 60 }))).toEqual(["AWAY", null]);
  });
  it("a point really inside another place beats the allowance", () => {
    const next: Place = { key: "n", name: "Next Door", lat: 26.8025, lng: 80.9, radiusM: 100 };
    expect(shape(at({ lat: 26.8022, lng: 80.9 }, { accuracyM: 100, places: [A, next] }))).toEqual(["AT_PLACE", "Next Door"]);
  });
  it("signal lost keeps its status and says where the person was last", () => {
    const old = new Date(now.getTime() - 30 * 60_000);
    expect(shape(at(B, { lastPingAt: old }))).toEqual(["SIGNAL_LOST", "Site B"]);
    expect(shape(at(null, { checkInAt: old }))).toEqual(["SIGNAL_LOST", null]);
  });
  it("no point yet, and an own site without GPS", () => {
    expect(shape(at(null))).toEqual(["NO_DATA", null]);
    expect(shape(at(B, { own: null, distanceM: null }))).toEqual(["AT_PLACE", "Site B"]);
    expect(shape(at({ lat: 26.82, lng: 80.9 }, { own: null, distanceM: null }))).toEqual(["NO_DATA", null]);
  });
  it("still knows the own site when it is no longer in the list (made inactive)", () => {
    expect(shape(at(A, { places: [B] }))).toEqual(["ON_SITE", "Site A"]);
  });
});

describe("placeOf", () => {
  const wide: Place = { ...B, key: "w", name: "Wide", lat: 26.8015, radiusM: 500 };
  it("overlap: the own site wins, else the nearest", () => {
    const p = { lat: 26.8012, lng: 80.9 };
    expect(placeOf(p, "a", [wide, A])?.name).toBe("Site A");
    expect(placeOf(p, "x", [A, wide])?.name).toBe("Wide");
  });
});

describe("signal-lost email", () => {
  const row = { name: "Sunil", mobile: "", siteName: "Site A", lastPingAt: now, checkInAt: now, lastDistanceM: 5560, placeName: null };
  it("names a saved place, else gives the distance", () => {
    expect(buildGapEmail([{ ...row, placeName: "Site B" }], now, 20).text).toContain("(just now) at Site B");
    expect(buildGapEmail([{ ...row, placeName: "Site B" }], now, 20).text).not.toContain("m from site");
    expect(buildGapEmail([row], now, 20).text).toContain(", 5560 m from site");
  });
});

describe("presence checks switch", () => {
  const stored = [{ start: "12:00", end: "13:30" }];
  it("is off, and the stored times still read when it is on", () => {
    expect(windowsOf(stored)).toEqual([]);
    expect(windowsOf(stored, true)).toEqual(stored);
  });
});
