import { describe, expect, it } from "vitest";
import type { Role } from "@prisma/client";
import {
  canViewSiteBoq,
  canEditSiteItemTracking,
  canEditItems,
  canEditVendors,
  canEditSites,
  canEditSettings,
  canFlipMode,
  canViewAuditLog,
  canCreatePo,
  canCreateDashboardSite,
  canEditDashboardSite,
  canDeleteDashboardSite,
  canAssignDashboardTasks,
  canViewSiteTracker,
  canEditSiteTracker,
  canViewOpsBoq,
  canEditOpsBoq,
  canManageUsers,
  canViewOnboardingModule,
  canCreateOnboarding,
  canReviewKyc,
  canReviewPayment,
  canPrepareLoi,
  canCompanySign,
  canManageOnboardingAdmin,
  canViewOnboarding,
  canViewSiteExpense,
  canSubmitSiteExpense,
  canApproveSiteExpense,
  canManageSiteExpenseAccounts,
  canAdminSiteExpense,
  siteExpenseScope,
  canViewSiteExpenseBudget,
  siteExpenseReportScope,
  canViewSiteExpenseToken,
  canEditSiteExpenseToken,
  canViewSiteExpenseContracts,
  canEditSiteExpenseContracts,
  canDeleteSiteExpenseContract,
  canViewSiteExpenseGodown,
  canEditSiteExpenseGodown,
} from "./permissions";

/** Every value of the Role enum — a new role must be added here and decided in plan.md section 12. */
const ALL_ROLES: Role[] = [
  "FRANCHISEE",
  "SALES",
  "LEGAL",
  "INTERIORS",
  "PROJECT_MANAGER",
  "ACCOUNTS",
  "HR",
  "CULINARY",
  "MARKETING",
  "OPERATIONS",
  "MANAGEMENT",
  "ADMIN",
];

function user(role: Role) {
  return { role };
}

/** Asserts `check` is true for exactly `allowed` and false for every other role. */
function expectOnly(check: (u: { role: Role }) => boolean, allowed: Role[]) {
  for (const role of ALL_ROLES) {
    expect(check(user(role)), `${check.name} for ${role}`).toBe(allowed.includes(role));
  }
}

/** plan.md section 12's role matrix, verified function-by-function against every role. */
describe("permissions — plan.md section 12 role matrix", () => {
  it("View Site BOQ + Operations BOQ: Admin, Operations, Project Manager, Interiors, Accounts, Management", () => {
    const viewers: Role[] = ["ADMIN", "OPERATIONS", "PROJECT_MANAGER", "INTERIORS", "ACCOUNTS", "MANAGEMENT"];
    expectOnly(canViewSiteBoq, viewers);
    expectOnly(canViewOpsBoq, viewers);
  });

  it("Edit qty/remark/order-tracking: Admin, Operations, Project Manager, Interiors (not Accounts/Management)", () => {
    expectOnly(canEditSiteItemTracking, ["ADMIN", "OPERATIONS", "PROJECT_MANAGER", "INTERIORS"]);
  });

  it("Create/download POs: the BOQ editors plus Accounts (Management is view-only)", () => {
    expectOnly(canCreatePo, ["ADMIN", "OPERATIONS", "PROJECT_MANAGER", "INTERIORS", "ACCOUNTS"]);
  });

  it("Operations BOQ edits: Admin + Operations only", () => {
    expectOnly(canEditOpsBoq, ["ADMIN", "OPERATIONS"]);
  });

  it("Site Tracker: every internal role except HR views, only Admin/Operations/Project Manager/Interiors edit, FRANCHISEE nothing", () => {
    expectOnly(canViewSiteTracker, ALL_ROLES.filter((r) => r !== "FRANCHISEE" && r !== "HR"));
    expectOnly(canEditSiteTracker, ["ADMIN", "OPERATIONS", "PROJECT_MANAGER", "INTERIORS"]);
  });

  it("Admin-only: items/vendor rates, vendors, sites, settings, mode, audit log, users, Dashboard site CRUD, task assignment", () => {
    for (const check of [
      canEditItems,
      canEditVendors,
      canEditSites,
      canEditSettings,
      canFlipMode,
      canViewAuditLog,
      canManageUsers,
      canCreateDashboardSite,
      canEditDashboardSite,
      canDeleteDashboardSite,
      canAssignDashboardTasks,
    ]) {
      expectOnly(check, ["ADMIN"]);
    }
  });
});

/** Store onboarding role mapping (plan.md section 13; existing roles reused, decided 2026-11-13). */
describe("permissions — store onboarding role matrix", () => {
  it("module visible: Admin, Sales, Legal, Accounts, Management", () => {
    expectOnly(canViewOnboardingModule, ["ADMIN", "SALES", "LEGAL", "ACCOUNTS", "MANAGEMENT"]);
  });

  it("create: Sales + Admin", () => {
    expectOnly(canCreateOnboarding, ["ADMIN", "SALES"]);
  });

  it("KYC review and LOI prepare/release: Legal + Admin", () => {
    expectOnly(canReviewKyc, ["ADMIN", "LEGAL"]);
    expectOnly(canPrepareLoi, ["ADMIN", "LEGAL"]);
  });

  it("payment verification: Accounts + Admin", () => {
    expectOnly(canReviewPayment, ["ADMIN", "ACCOUNTS"]);
  });

  it("company countersign: Management + Admin", () => {
    expectOnly(canCompanySign, ["ADMIN", "MANAGEMENT"]);
  });

  it("Admin-only: delete, e-sign events/retry, email templates", () => {
    expectOnly(canManageOnboardingAdmin, ["ADMIN"]);
  });

  it("a franchisee reaches only their own onboarding; staff roles in the module reach any", () => {
    expect(canViewOnboarding({ role: "FRANCHISEE", id: "u1" }, { franchiseeUserId: "u1" })).toBe(true);
    expect(canViewOnboarding({ role: "FRANCHISEE", id: "u1" }, { franchiseeUserId: "u2" })).toBe(false);
    expect(canViewOnboarding({ role: "OPERATIONS", id: "x" }, { franchiseeUserId: "u1" })).toBe(false);
    expect(canViewOnboarding({ role: "LEGAL", id: "x" }, { franchiseeUserId: "u1" })).toBe(true);
  });
});

describe("permissions — Site Expense (Admin only for now)", () => {
  const roles: Role[] = [
    "FRANCHISEE", "SALES", "LEGAL", "INTERIORS", "PROJECT_MANAGER", "ACCOUNTS",
    "HR", "CULINARY", "MARKETING", "OPERATIONS", "MANAGEMENT", "ADMIN",
  ];
  const checks = [
    canViewSiteExpense,
    canSubmitSiteExpense,
    canApproveSiteExpense,
    canManageSiteExpenseAccounts,
    canAdminSiteExpense,
  ];

  it("every Site Expense check is true for ADMIN and false for everyone else", () => {
    for (const check of checks) {
      for (const role of roles) {
        expect(check({ role }), `${check.name} ${role}`).toBe(role === "ADMIN");
      }
    }
  });
});

describe("permissions — Site Expense row scope", () => {
  it("ADMIN sees all rows, everyone else none (until more roles are enabled)", () => {
    expect(siteExpenseScope({ role: "ADMIN" })).toBe("ALL");
    expect(siteExpenseScope({ role: "PROJECT_MANAGER" })).toBe("NONE");
    expect(siteExpenseScope({ role: "FRANCHISEE" })).toBe("NONE");
  });

  it("Overview and Reports show the company picture to everyone who can open the module", () => {
    expect(siteExpenseReportScope({ role: "ADMIN" })).toBe("ALL");
    // No role is a supervisor-only role yet, so everyone else is "ALL" too once they can see the module at all.
    expect(siteExpenseReportScope({ role: "PROJECT_MANAGER" })).toBe("ALL");
  });

  it("the Token is viewable by see-all roles and editable by Accounts / Admin only", () => {
    expect(canViewSiteExpenseToken({ role: "ADMIN" })).toBe(true);
    expect(canEditSiteExpenseToken({ role: "ADMIN" })).toBe(true);
    for (const role of ["PROJECT_MANAGER", "SALES", "FRANCHISEE"] as const) {
      expect(canViewSiteExpenseToken({ role }), role).toBe(false);
      expect(canEditSiteExpenseToken({ role }), role).toBe(false);
    }
  });

  it("Contracts and Godown: see-all roles view, Accounts / Admin record, Admin deletes a contract", () => {
    const checks = [canViewSiteExpenseContracts, canEditSiteExpenseContracts, canDeleteSiteExpenseContract, canViewSiteExpenseGodown, canEditSiteExpenseGodown];
    for (const check of checks) {
      expect(check({ role: "ADMIN" }), check.name).toBe(true);
      expect(check({ role: "PROJECT_MANAGER" }), check.name).toBe(false);
      expect(check({ role: "FRANCHISEE" }), check.name).toBe(false);
    }
  });

  it("the Budget tab needs the see-all scope", () => {
    expect(canViewSiteExpenseBudget({ role: "ADMIN" })).toBe(true);
    expect(canViewSiteExpenseBudget({ role: "PROJECT_MANAGER" })).toBe(false);
  });
});
