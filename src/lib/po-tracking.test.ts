import { describe, expect, it } from "vitest";
import {
  deliveryReminderDue,
  dispatchReminderDue,
  dispatchStatusOf,
  isDelayedOverall,
  receivingStatusOf,
  todayIst,
  trackingStateOf,
} from "./po-tracking";

const d = (s: string) => new Date(`${s}T00:00:00.000Z`);
const TODAY = d("2026-12-10");

describe("dispatch / receiving status", () => {
  it("dispatch: Pending, Partial, Complete (any FULL)", () => {
    expect(dispatchStatusOf([])).toBe("Pending");
    expect(dispatchStatusOf([{ type: "PARTIAL" }])).toBe("Partial");
    expect(dispatchStatusOf([{ type: "PARTIAL" }, { type: "FULL" }])).toBe("Complete");
  });
  it("receiving: damage wins, then full, then partial", () => {
    expect(receivingStatusOf([])).toBe("Pending");
    expect(receivingStatusOf([{ type: "PARTIAL" }])).toBe("Partially Received");
    expect(receivingStatusOf([{ type: "FULL" }])).toBe("Received");
    expect(receivingStatusOf([{ type: "FULL" }, { type: "WITH_DAMAGE" }])).toBe("Received with Damage");
  });
});

describe("trackingStateOf (overall status + days delayed)", () => {
  const base = { dispatches: [], receivings: [], expectedDispatchOn: null, expectedDeliveryOn: null, today: TODAY };

  it("Awaiting Dispatch when nothing is due yet", () => {
    expect(trackingStateOf({ ...base, expectedDispatchOn: d("2026-12-12") }).overall).toBe("Awaiting Dispatch");
    expect(trackingStateOf(base).overall).toBe("Awaiting Dispatch");
  });
  it("Dispatch Delayed once the expected dispatch date has passed", () => {
    const s = trackingStateOf({ ...base, expectedDispatchOn: d("2026-12-07") });
    expect(s.overall).toBe("Dispatch Delayed");
    expect(s.daysDelayed).toBe(3);
  });
  it("is not delayed on the expected date itself", () => {
    expect(trackingStateOf({ ...base, expectedDispatchOn: TODAY }).overall).toBe("Awaiting Dispatch");
  });
  it("Dispatched / Partially Dispatched, then Delivery Delayed after the expected delivery date", () => {
    expect(trackingStateOf({ ...base, dispatches: [{ type: "FULL" }], expectedDeliveryOn: d("2026-12-20") }).overall).toBe("Dispatched");
    expect(trackingStateOf({ ...base, dispatches: [{ type: "PARTIAL" }] }).overall).toBe("Partially Dispatched");
    const late = trackingStateOf({ ...base, dispatches: [{ type: "FULL" }], expectedDeliveryOn: d("2026-12-08") });
    expect(late.overall).toBe("Delivery Delayed");
    expect(late.daysDelayed).toBe(2);
  });
  it("receiving status takes over once receiving has started, and nothing is 'delayed' any more", () => {
    const s = trackingStateOf({ ...base, dispatches: [{ type: "FULL" }], receivings: [{ type: "PARTIAL" }], expectedDeliveryOn: d("2026-12-01") });
    expect(s.overall).toBe("Partially Received");
    expect(s.daysDelayed).toBe(0);
    expect(isDelayedOverall(s.overall)).toBe(false);
  });
});

describe("reminders", () => {
  it("dispatcher is reminded the day before the expected dispatch, once, while still pending", () => {
    expect(dispatchReminderDue({ expectedDispatchOn: d("2026-12-11"), alreadySent: false, dispatch: "Pending", today: TODAY })).toBe(true);
    expect(dispatchReminderDue({ expectedDispatchOn: d("2026-12-13"), alreadySent: false, dispatch: "Pending", today: TODAY })).toBe(false);
    expect(dispatchReminderDue({ expectedDispatchOn: d("2026-12-11"), alreadySent: true, dispatch: "Pending", today: TODAY })).toBe(false);
    expect(dispatchReminderDue({ expectedDispatchOn: d("2026-12-11"), alreadySent: false, dispatch: "Complete", today: TODAY })).toBe(false);
    expect(dispatchReminderDue({ expectedDispatchOn: null, alreadySent: false, dispatch: "Pending", today: TODAY })).toBe(false);
  });
  it("supervisor is reminded the day before the expected delivery while receiving is pending", () => {
    expect(deliveryReminderDue({ expectedDeliveryOn: d("2026-12-11"), alreadySent: false, receiving: "Pending", today: TODAY })).toBe(true);
    expect(deliveryReminderDue({ expectedDeliveryOn: d("2026-12-11"), alreadySent: false, receiving: "Received", today: TODAY })).toBe(false);
  });
});

describe("todayIst", () => {
  it("is the India calendar date, even when UTC is still the previous day", () => {
    expect(todayIst(new Date("2026-12-09T20:00:00Z")).toISOString().slice(0, 10)).toBe("2026-12-10");
    expect(todayIst(new Date("2026-12-10T10:00:00Z")).toISOString().slice(0, 10)).toBe("2026-12-10");
  });
});
