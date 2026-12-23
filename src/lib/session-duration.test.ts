import { describe, expect, it } from "vitest";
import { DEFAULT_SESSION_DURATION_MS, SUPERVISOR_SESSION_DURATION_MS, sessionDurationMs } from "./session-duration";

describe("sessionDurationMs", () => {
  it("keeps supervisors logged in for ~400 days", () => {
    expect(sessionDurationMs("SITE_SUPERVISOR")).toBe(SUPERVISOR_SESSION_DURATION_MS);
    expect(SUPERVISOR_SESSION_DURATION_MS).toBe(400 * 24 * 60 * 60 * 1000);
  });
  it("keeps 7 days for everyone else and when no role is given", () => {
    expect(sessionDurationMs("ADMIN")).toBe(DEFAULT_SESSION_DURATION_MS);
    expect(sessionDurationMs("FRANCHISEE")).toBe(DEFAULT_SESSION_DURATION_MS);
    expect(sessionDurationMs()).toBe(7 * 24 * 60 * 60 * 1000);
  });
});
