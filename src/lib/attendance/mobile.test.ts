import { describe, expect, it } from "vitest";
import { normalizeMobile, supervisorPlaceholderEmail } from "./mobile";

describe("normalizeMobile", () => {
  it("accepts the common ways people type a number", () => {
    for (const v of ["9876543210", "98765 43210", "+91 98765-43210", "09876543210", "919876543210", " (98765) 43210 "]) {
      expect(normalizeMobile(v)).toBe("9876543210");
    }
  });
  it("rejects anything else", () => {
    for (const v of ["", "12345", "5876543210", "98765432101", "abc", "rahul@x.com", "+1 9876543210", "98765x3210"]) {
      expect(normalizeMobile(v)).toBeNull();
    }
  });
  it("builds a placeholder email that can not receive mail", () => {
    expect(supervisorPlaceholderEmail("9876543210")).toBe("9876543210@supervisor.invalid");
  });
});
