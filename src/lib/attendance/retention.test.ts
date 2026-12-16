import { describe, expect, it } from "vitest";
import { retentionCutoff } from "./retention";

describe("retentionCutoff", () => {
  it("is exactly N days before now", () => {
    expect(retentionCutoff(new Date("2026-12-16T00:00:00Z"), 90).toISOString()).toBe("2026-09-17T00:00:00.000Z");
    expect(retentionCutoff(new Date("2026-12-16T00:00:00Z"), 7).toISOString()).toBe("2026-12-09T00:00:00.000Z");
  });
});
