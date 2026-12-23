import { describe, expect, it } from "vitest";
import { isTrackerAppUserAgent } from "./tracker-app";

describe("isTrackerAppUserAgent", () => {
  it("recognises the supervisor app", () => {
    expect(isTrackerAppUserAgent("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120 Mobile FraternitiTracker/1")).toBe(true);
  });
  it("ignores normal browsers and empty values", () => {
    expect(isTrackerAppUserAgent("Mozilla/5.0 (Windows NT 10.0) Chrome/120")).toBe(false);
    expect(isTrackerAppUserAgent("")).toBe(false);
    expect(isTrackerAppUserAgent(null)).toBe(false);
    expect(isTrackerAppUserAgent(undefined)).toBe(false);
  });
});
