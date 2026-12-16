import { describe, expect, it } from "vitest";
import type { Role } from "@prisma/client";
import { canSeeModule, landingPathForRole, type AppModule } from "./role-access";

const NO_BOQ_ROLES: Role[] = ["SALES", "LEGAL", "CULINARY", "MARKETING"];
const ONBOARDING_ROLES: Role[] = ["ADMIN", "SALES", "LEGAL", "ACCOUNTS", "MANAGEMENT"];
const BOQ_ROLES: Role[] = ["ADMIN", "OPERATIONS", "PROJECT_MANAGER", "INTERIORS", "ACCOUNTS", "MANAGEMENT"];

function visibleModules(role: Role): AppModule[] {
  const all: AppModule[] = ["dashboard", "site-tracker", "site-boq", "operations-boq", "store-onboarding", "offer-letter"];
  return all.filter((m) => canSeeModule(role, m));
}

describe("role-access — sidebar modules per role (plan.md section 12)", () => {
  it("Marketing/Culinary see Dashboard + Site Tracker only", () => {
    for (const role of ["CULINARY", "MARKETING"] as Role[]) {
      expect(visibleModules(role), role).toEqual(["dashboard", "site-tracker"]);
    }
  });

  it("Sales/Legal see Dashboard + Site Tracker + Store Onboarding (no BOQ)", () => {
    for (const role of ["SALES", "LEGAL"] as Role[]) {
      expect(visibleModules(role), role).toEqual(["dashboard", "site-tracker", "store-onboarding"]);
    }
  });

  it("Operations, PM, Interiors see the four original modules (no onboarding)", () => {
    for (const role of ["OPERATIONS", "PROJECT_MANAGER", "INTERIORS"] as Role[]) {
      expect(visibleModules(role), role).toEqual(["dashboard", "site-tracker", "site-boq", "operations-boq"]);
    }
  });

  it("Accounts, Management see all five modules; Admin also sees Offer Letter", () => {
    expect(visibleModules("ADMIN")).toEqual(["dashboard", "site-tracker", "site-boq", "operations-boq", "store-onboarding", "offer-letter"]);
    for (const role of ["ACCOUNTS", "MANAGEMENT"] as Role[]) {
      expect(visibleModules(role), role).toEqual(["dashboard", "site-tracker", "site-boq", "operations-boq", "store-onboarding"]);
    }
    expect(ONBOARDING_ROLES.every((r) => canSeeModule(r, "store-onboarding"))).toBe(true);
  });

  it("FRANCHISEE sees Dashboard only", () => {
    expect(visibleModules("FRANCHISEE")).toEqual(["dashboard"]);
  });
});

describe("role-access — Offer Letter", () => {
  it("HR sees Offer Letter and nothing else", () => {
    expect(visibleModules("HR")).toEqual(["offer-letter"]);
  });

  it("Admin sees Offer Letter too; every other role (incl. FRANCHISEE) does not", () => {
    expect(canSeeModule("ADMIN", "offer-letter")).toBe(true);
    for (const role of ["FRANCHISEE", "SALES", "LEGAL", "INTERIORS", "PROJECT_MANAGER", "ACCOUNTS", "CULINARY", "MARKETING", "OPERATIONS", "MANAGEMENT"] as Role[]) {
      expect(canSeeModule(role, "offer-letter"), role).toBe(false);
    }
  });

  it("HR lands on /offer-letter", () => {
    expect(landingPathForRole("HR")).toBe("/offer-letter");
  });
});

describe("role-access — landing page", () => {
  it("roles that can open Site BOQ land there (Admin keeps /site-boq, which ci-smoke asserts)", () => {
    for (const role of BOQ_ROLES) expect(landingPathForRole(role), role).toBe("/site-boq");
  });

  it("everyone else lands on the Dashboard instead of a 403", () => {
    for (const role of [...NO_BOQ_ROLES, "FRANCHISEE" as Role]) expect(landingPathForRole(role), role).toBe("/dashboard");
  });

  it("a franchisee mid-onboarding lands on the portal's Welcome page", () => {
    for (const status of [
      "AWAITING_KYC_PAYMENT",
      "UNDER_REVIEW",
      "CORRECTIONS_REQUESTED",
      "READY_FOR_SIGNATURE",
      "FRANCHISE_SIGNED",
    ] as const) {
      expect(landingPathForRole("FRANCHISEE", status), status).toBe("/onboarding/welcome");
    }
  });

  it("a converted franchisee (LOI Complete) goes to the Dashboard, not the portal", () => {
    expect(landingPathForRole("FRANCHISEE", "LOI_COMPLETE")).toBe("/dashboard");
  });
});

describe("role-access — Site Expense (Admin only for now)", () => {
  it("only ADMIN sees the Site Expense module", () => {
    const roles: Role[] = [
      "FRANCHISEE", "SALES", "LEGAL", "INTERIORS", "PROJECT_MANAGER", "ACCOUNTS",
      "HR", "CULINARY", "MARKETING", "OPERATIONS", "MANAGEMENT", "ADMIN",
    ];
    for (const role of roles) {
      expect(canSeeModule(role, "site-expense"), role).toBe(role === "ADMIN");
    }
  });
});

describe("role-access — Attendance", () => {
  it("a Site Supervisor sees only Attendance and lands on /attendance", () => {
    const all: AppModule[] = [
      "dashboard", "site-tracker", "site-boq", "operations-boq", "store-onboarding", "site-expense", "offer-letter", "attendance",
    ];
    expect(all.filter((m) => canSeeModule("SITE_SUPERVISOR", m))).toEqual(["attendance"]);
    expect(landingPathForRole("SITE_SUPERVISOR")).toBe("/attendance");
  });
  it("Attendance is visible to Admin and Site Supervisor only", () => {
    const roles: Role[] = [
      "FRANCHISEE", "SALES", "LEGAL", "INTERIORS", "PROJECT_MANAGER", "ACCOUNTS",
      "HR", "CULINARY", "MARKETING", "OPERATIONS", "MANAGEMENT", "ADMIN", "SITE_SUPERVISOR",
    ];
    for (const role of roles) {
      expect(canSeeModule(role, "attendance"), role).toBe(role === "ADMIN" || role === "SITE_SUPERVISOR");
    }
  });
});
