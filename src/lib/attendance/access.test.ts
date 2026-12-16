import { describe, expect, it } from "vitest";
import type { Role } from "@prisma/client";
import { canAdminAttendance, canUseAttendance } from "./access";

const ROLES: Role[] = ["FRANCHISEE", "SALES", "LEGAL", "INTERIORS", "PROJECT_MANAGER", "ACCOUNTS", "HR", "CULINARY", "MARKETING", "OPERATIONS", "MANAGEMENT", "ADMIN", "SITE_SUPERVISOR"];

describe("attendance access", () => {
  it("only Admin and Site Supervisor can use Attendance", () => {
    for (const role of ROLES) expect(canUseAttendance({ role }), role).toBe(role === "ADMIN" || role === "SITE_SUPERVISOR");
  });
  it("only Admin gets reports, review, supervisors and settings: a supervisor never sees anyone else's attendance", () => {
    for (const role of ROLES) expect(canAdminAttendance({ role }), role).toBe(role === "ADMIN");
  });
});
