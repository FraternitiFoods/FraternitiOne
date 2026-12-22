import { describe, expect, it } from "vitest";
import { ago, clampRecordedAt, gapAlertDue, hashTrackingToken, isUsableFix, newTrackingToken, parsePingBody, trackerNote, trackingExpired, trackingStatus } from "./tracking";

const T0 = Date.parse("2026-12-19T05:00:00Z");
const min = (n: number) => n * 60_000;

describe("tracking token", () => {
  it("stores only a hash that matches the token", () => {
    const { token, hash } = newTrackingToken();
    expect(token.length).toBeGreaterThanOrEqual(40);
    expect(hash).not.toContain(token);
    expect(hashTrackingToken(token)).toBe(hash);
    expect(hashTrackingToken(token + "x")).not.toBe(hash);
  });
  it("never repeats", () => {
    expect(newTrackingToken().token).not.toBe(newTrackingToken().token);
  });
});

describe("parsePingBody", () => {
  const good = { lat: 28.41, lng: 77.1, acc: 18.5, t: T0, sim: false, kind: "move" };
  it("accepts a normal batch", () => {
    const r = parsePingBody({ points: [good, { ...good, t: T0 + 1, kind: "heartbeat" }] });
    expect(r.ok && r.points).toHaveLength(2);
  });
  it("maps fields and defaults", () => {
    const r = parsePingBody({ points: [{ lat: 1, lng: 2, t: T0 }] });
    expect(r.ok && r.points[0]).toEqual({ lat: 1, lng: 2, accuracyM: null, t: T0, simulated: false, kind: null });
  });
  it("accepts a diag-only report (no points) and cleans the text", () => {
    const r = parsePingBody({ points: [], diag: { fixAt: 0, err: "  no fix\nyet\u0007  ", v: "1.1" } });
    expect(r.ok && r.points).toHaveLength(0);
    expect(r.ok && r.diag).toEqual({ fixAtMs: null, error: "no fix yet", appVersion: "1.1" });
  });
  it("keeps the phone's last fix time and drops empty text", () => {
    const r = parsePingBody({ points: [good], diag: { fixAt: T0, err: "   " } });
    expect(r.ok && r.diag).toEqual({ fixAtMs: T0, error: null, appVersion: null });
  });
  it("has no diag when none is sent", () => {
    const r = parsePingBody({ points: [good] });
    expect(r.ok && r.diag).toBeNull();
  });
  it("rejects empty, huge and malformed bodies", () => {
    expect(parsePingBody({ points: [] }).ok).toBe(false);
    expect(parsePingBody({}).ok).toBe(false);
    expect(parsePingBody({ points: [], diag: { err: "x".repeat(501) } }).ok).toBe(false);
    expect(parsePingBody({ points: Array.from({ length: 101 }, () => good) }).ok).toBe(false);
    expect(parsePingBody({ points: [{ ...good, lat: 91 }] }).ok).toBe(false);
    expect(parsePingBody({ points: [{ ...good, t: "now" }] }).ok).toBe(false);
    expect(parsePingBody("x").ok).toBe(false);
  });
  it("drops the (0,0) no-fix value", () => {
    const r = parsePingBody({ points: [{ ...good, lat: 0, lng: 0 }, good] });
    expect(r.ok && r.points).toHaveLength(1);
  });
});

describe("clampRecordedAt", () => {
  it("keeps a normal point", () => {
    expect(clampRecordedAt(T0 - min(5), T0, T0 - min(60))?.getTime()).toBe(T0 - min(5));
  });
  it("never lets a point be in the future (phone clock ahead)", () => {
    expect(clampRecordedAt(T0 + min(1), T0, T0 - min(60))?.getTime()).toBe(T0);
  });
  it("drops a point from before check in", () => {
    expect(clampRecordedAt(T0 - min(90), T0, T0 - min(60))).toBeNull();
  });
});

describe("trackingStatus", () => {
  const base = { radiusM: 200, checkInAt: new Date(T0 - min(60)), gapMinutes: 20 };
  const at = (m: number) => new Date(T0 - min(m));
  it("on site when inside the radius and fresh", () => {
    expect(trackingStatus({ ...base, distanceM: 42, lastPingAt: at(1), now: new Date(T0) })).toBe("ON_SITE");
  });
  it("away when outside the radius", () => {
    expect(trackingStatus({ ...base, distanceM: 450, lastPingAt: at(1), now: new Date(T0) })).toBe("AWAY");
  });
  it("signal lost beats distance", () => {
    expect(trackingStatus({ ...base, distanceM: 42, lastPingAt: at(21), now: new Date(T0) })).toBe("SIGNAL_LOST");
  });
  it("exactly at the limit is still fine", () => {
    expect(trackingStatus({ ...base, distanceM: 42, lastPingAt: at(20), now: new Date(T0) })).toBe("ON_SITE");
  });
  it("no point yet: no data first, signal lost once check in is old", () => {
    expect(trackingStatus({ ...base, distanceM: null, lastPingAt: null, checkInAt: at(5), now: new Date(T0) })).toBe("NO_DATA");
    expect(trackingStatus({ ...base, distanceM: null, lastPingAt: null, checkInAt: at(30), now: new Date(T0) })).toBe("SIGNAL_LOST");
  });
  it("site without a GPS point has no distance verdict", () => {
    expect(trackingStatus({ ...base, distanceM: null, radiusM: null, lastPingAt: at(1), now: new Date(T0) })).toBe("NO_DATA");
  });
});

describe("gapAlertDue", () => {
  const now = new Date(T0);
  const day = (over: Partial<Parameters<typeof gapAlertDue>[0]>) => ({ lastPingAt: new Date(T0 - min(30)), checkInAt: new Date(T0 - min(120)), gapAlertedAt: null, ...over });
  it("fires once the silence passes the limit", () => {
    expect(gapAlertDue(day({}), now, 20)).toBe(true);
    expect(gapAlertDue(day({ lastPingAt: new Date(T0 - min(10)) }), now, 20)).toBe(false);
  });
  it("does not repeat for the same silence", () => {
    expect(gapAlertDue(day({ gapAlertedAt: new Date(T0 - min(5)) }), now, 20)).toBe(false);
  });
  it("fires again after a point arrived and the signal was lost again", () => {
    expect(gapAlertDue(day({ lastPingAt: new Date(T0 - min(25)), gapAlertedAt: new Date(T0 - min(60)) }), now, 20)).toBe(true);
  });
  it("a day that never sent a point alerts once, from check in", () => {
    expect(gapAlertDue(day({ lastPingAt: null }), now, 20)).toBe(true);
    expect(gapAlertDue(day({ lastPingAt: null, gapAlertedAt: new Date(T0 - min(5)) }), now, 20)).toBe(false);
  });
  it("nothing to compare against means no alert", () => {
    expect(gapAlertDue(day({ lastPingAt: null, checkInAt: null }), now, 20)).toBe(false);
  });
});

describe("ago", () => {
  const now = new Date(T0);
  it("words", () => {
    expect(ago(null, now)).toBe("never");
    expect(ago(new Date(T0 - 20_000), now)).toBe("just now");
    expect(ago(new Date(T0 - min(7)), now)).toBe("7 min ago");
    expect(ago(new Date(T0 - min(135)), now)).toBe("2 h 15 min ago");
  });
});

describe("trackingStatus with accuracy", () => {
  const base = { radiusM: 100, checkInAt: new Date(T0 - min(60)), gapMinutes: 20, lastPingAt: new Date(T0 - min(1)), now: new Date(T0) };
  it("outside the radius but within the GPS error: benefit of the doubt", () => {
    expect(trackingStatus({ ...base, distanceM: 140, accuracyM: 60 })).toBe("ON_SITE");
  });
  it("outside the radius even after the GPS error: away", () => {
    expect(trackingStatus({ ...base, distanceM: 240, accuracyM: 60 })).toBe("AWAY");
  });
  it("unknown accuracy behaves as before", () => {
    expect(trackingStatus({ ...base, distanceM: 140, accuracyM: null })).toBe("AWAY");
    expect(trackingStatus({ ...base, distanceM: 140 })).toBe("AWAY");
  });
});

describe("isUsableFix", () => {
  it("trusts good or unknown accuracy, not a wide guess", () => {
    expect(isUsableFix(150)).toBe(true);
    expect(isUsableFix(151)).toBe(false);
    expect(isUsableFix(null)).toBe(true);
    expect(isUsableFix(undefined)).toBe(true);
  });
});

describe("trackingExpired", () => {
  const checkIn = new Date(T0);
  it("is false up to 14 hours after Check In and true after", () => {
    expect(trackingExpired(checkIn, new Date(T0 + 14 * 3_600_000))).toBe(false);
    expect(trackingExpired(checkIn, new Date(T0 + 14 * 3_600_000 + 1))).toBe(true);
  });
});

describe("trackerNote", () => {
  const now = new Date(T0);
  it("is null when the phone never reported", () => {
    expect(trackerNote({ diagAt: null, fixAt: null, diag: null, appVersion: null, now })).toBeNull();
  });
  it("says the phone is alive but has no fix", () => {
    expect(trackerNote({ diagAt: new Date(T0 - min(2)), fixAt: null, diag: null, appVersion: "1.1", now })).toBe("Phone reported 2 min ago · no GPS fix yet · app 1.1");
  });
  it("shows the last fix and the last error", () => {
    expect(trackerNote({ diagAt: new Date(T0), fixAt: new Date(T0 - min(9)), diag: "http 500", appVersion: null, now })).toBe("Phone reported just now · GPS fix 9 min ago · error: http 500");
  });
});
