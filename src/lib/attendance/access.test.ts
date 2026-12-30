import { describe, expect, it } from "vitest";
import type { Role } from "@prisma/client";
import { canAdminAttendance, canMarkAttendance, canUseAttendance, canViewGroup } from "./access";

const ROLES: Role[] = ["FRANCHISEE", "SALES", "LEGAL", "INTERIORS", "PROJECT_MANAGER", "ACCOUNTS", "HR", "CULINARY", "MARKETING", "OPERATIONS", "MANAGEMENT", "ADMIN", "SITE_SUPERVISOR"];

describe("attendance access", () => {
  it("Admin, Site Supervisor and Management can open Attendance, and anyone switched ON as a company employee", () => {
    for (const role of ROLES) expect(canUseAttendance({ role, companyAttendance: false }), role).toBe(["ADMIN", "SITE_SUPERVISOR", "MANAGEMENT"].includes(role));
    for (const role of ROLES) expect(canUseAttendance({ role, companyAttendance: true }), role).toBe(true);
  });
  it("Management sees the company side only, never supervisors; an employee sees nobody else", () => {
    for (const companyAttendance of [false, true]) {
      for (const role of ROLES) {
        expect(canViewGroup({ role, companyAttendance }, "SITE"), role).toBe(role === "ADMIN");
        expect(canViewGroup({ role, companyAttendance }, "COMPANY"), role).toBe(role === "ADMIN" || role === "MANAGEMENT");
      }
    }
  });
  it("only a switched-on person can mark company attendance, and never a supervisor", () => {
    for (const role of ROLES) expect(canMarkAttendance({ role, companyAttendance: false }, "COMPANY"), role).toBe(false);
    for (const role of ROLES) expect(canMarkAttendance({ role, companyAttendance: true }, "COMPANY"), role).toBe(role !== "SITE_SUPERVISOR");
    expect(canMarkAttendance({ role: "SALES", companyAttendance: true }, "SITE")).toBe(false);
  });
  it("only Admin gets reports, review, supervisors and settings: a supervisor never sees anyone else's attendance", () => {
    for (const role of ROLES) expect(canAdminAttendance({ role, companyAttendance: true }), role).toBe(role === "ADMIN");
  });
});
