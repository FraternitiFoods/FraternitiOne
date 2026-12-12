import "server-only";

import type { CurrentUser } from "@/lib/session";
import type { ExpenseScope } from "@/lib/site-expense-calc";
import {
  BOQ_EDIT_ROLES,
  BOQ_VIEW_ROLES,
  COMPANY_SIGN_ROLES,
  KYC_REVIEW_ROLES,
  LOI_PREPARE_ROLES,
  ONBOARDING_CREATE_ROLES,
  ONBOARDING_VIEW_ROLES,
  OPS_BOQ_EDIT_ROLES,
  PAYMENT_REVIEW_ROLES,
  PO_ROLES,
  SITE_EXPENSE_ACCOUNTS_ROLES,
  SITE_EXPENSE_ADMIN_ROLES,
  SITE_EXPENSE_APPROVE_ROLES,
  SITE_EXPENSE_SUBMIT_ROLES,
  SITE_EXPENSE_VIEW_ROLES,
  TRACKER_EDIT_ROLES,
  isExternalRole,
  isOfferLetterOnlyRole,
} from "@/lib/role-access";

/**
 * RBAC for this branch. The role -> module matrix is plan.md section 12 and
 * its role sets live in role-access.ts (also used by the sidebar). Site BOQ's
 * Admin-only rows are plan.md section 5:
 *   | Action                                              | Admin | Other roles |
 *   | Edit items, vendor rates, final vendor, add items    | yes   | no          |
 *   | Edit vendors, sites, settings, flip mode             | yes   | no          |
 *   | Lock / unlock a site                                 | yes   | no          |
 * "External" is just FRANCHISEE (plan.md section 2). Every function here is a
 * pure role check — mode gating and the Site lock gate live in
 * site-boq-write-guard.ts and are composed on top of these in each Server
 * Action. Per-user Dashboard task assignments are not role checks; see
 * dashboard-access.ts.
 */

/**
 * Creating/listing user accounts is scoped to ADMIN only.
 */
export function canManageUsers(user: Pick<CurrentUser, "role">): boolean {
  return user.role === "ADMIN";
}

/**
 * Site BOQ is limited to procurement / site-execution / money roles
 * (plan.md section 12, BOQ_VIEW_ROLES): every /site-boq/* page must 403
 * everyone else (FRANCHISEE, Marketing, Sales, Legal, HR, Culinary).
 */
export function canViewSiteBoq(user: Pick<CurrentUser, "role">): boolean {
  return BOQ_VIEW_ROLES.includes(user.role);
}

/**
 * SiteItem.qty / remarkSize and the order-tracking fields (poAmount, boqLink,
 * poLink, approvedVia, link, advanceGiven, stage, followUp, remarks).
 * BOQ_EDIT_ROLES: Admin, Operations, Project Manager, Interiors. Accounts and
 * Management can view Site BOQ but not edit it (plan.md section 12).
 */
export function canEditSiteItemTracking(user: Pick<CurrentUser, "role">): boolean {
  return BOQ_EDIT_ROLES.includes(user.role);
}

/**
 * Items (name/size/note), vendor rates and an item's final vendor, including
 * adding new items — row 3, Admin only. SiteItem.rateOverride is schema-only
 * for now (plan.md section 3: "the UI/data model must support a site-specific
 * override later") and has no edit path yet, so it isn't gated here.
 */
export function canEditItems(user: Pick<CurrentUser, "role">): boolean {
  return user.role === "ADMIN";
}

/** Vendor contact details (name, address, GSTIN, phone, email, note) — row 4, Admin only. */
export function canEditVendors(user: Pick<CurrentUser, "role">): boolean {
  return user.role === "ADMIN";
}

/** Sites: add, rename, opening date, short code, hide — row 4, Admin only. */
export function canEditSites(user: Pick<CurrentUser, "role">): boolean {
  return user.role === "ADMIN";
}

/** Company details, PO defaults/terms, urgency thresholds — row 4, Admin only. */
export function canEditSettings(user: Pick<CurrentUser, "role">): boolean {
  return user.role === "ADMIN";
}

/** Flipping app_settings.mode — row 4, Admin only. */
export function canFlipMode(user: Pick<CurrentUser, "role">): boolean {
  return user.role === "ADMIN";
}

/** Viewing the audit log (Settings → recent edits) — Admin only, same row as settings. */
export function canViewAuditLog(user: Pick<CurrentUser, "role">): boolean {
  return user.role === "ADMIN";
}

/** Lock / unlock a site — row 6, Admin only, in either mode (see site-boq-write-guard.ts: lock/unlock bypasses the mode gate entirely). */
export function canLockSite(user: Pick<CurrentUser, "role">): boolean {
  return user.role === "ADMIN";
}

/**
 * SiteItem.rateOverride — the per-site rate override plan.md section 3 called
 * out as "the UI/data model must support a site-specific override later."
 * Admin only, same actor as canEditItems but kept as its own function since
 * it's a SiteItem field (per site+item), not an Item field.
 */
export function canEditRateOverride(user: Pick<CurrentUser, "role">): boolean {
  return user.role === "ADMIN";
}

/**
 * Create/download Purchase Orders — PO_ROLES: the Site BOQ editors plus
 * Accounts (plan.md section 12). Management is view-only.
 */
export function canCreatePo(user: Pick<CurrentUser, "role">): boolean {
  return PO_ROLES.includes(user.role);
}

/**
 * Site Tracker (site-tracker-plan.md section 4, rule 6): every internal role
 * can view it (all sites); external roles get no sidebar item and a 403 on
 * pages and APIs.
 */
export function canViewSiteTracker(user: Pick<CurrentUser, "role">): boolean {
  return !isExternalRole(user.role) && !isOfferLetterOnlyRole(user.role);
}

/**
 * Status/assignee/remark/evidence-add edits — TRACKER_EDIT_ROLES: Admin,
 * Operations, Project Manager, Interiors (plan.md section 12). Every other
 * internal role is view-only; this supersedes site-tracker-plan.md section 4
 * rule 6 for edits.
 */
export function canEditSiteTracker(user: Pick<CurrentUser, "role">): boolean {
  return TRACKER_EDIT_ROLES.includes(user.role);
}

/** Evidence delete — site-tracker-plan.md section 4, rule 3: "Admin only." */
export function canDeleteTrackerEvidence(user: Pick<CurrentUser, "role">): boolean {
  return user.role === "ADMIN";
}

/**
 * Dashboard (dashboard-sheet-sync-plan.md section 2): internal roles see
 * every site; a FRANCHISEE sees only their own assigned site (enforced by
 * the page/query, not by hiding the module — a franchisee with no
 * assignment yet sees an empty state, not a 403).
 */
export function canViewAllDashboardSites(user: Pick<CurrentUser, "role">): boolean {
  return user.role !== "FRANCHISEE";
}

/** Creating a Dashboard site on the website (with the 402-step template) — Admin only. */
export function canCreateDashboardSite(user: Pick<CurrentUser, "role">): boolean {
  return user.role === "ADMIN";
}

/** Editing a website-created Dashboard site's details and step status/remark — Admin only. */
export function canEditDashboardSite(user: Pick<CurrentUser, "role">): boolean {
  return user.role === "ADMIN";
}

/** Adding / editing / deleting the links in a stage tile's three-dot box (any Dashboard site, sheet or website origin) — Admin only. Everyone who can see the site may view them. */
export function canManageStageLinks(user: Pick<CurrentUser, "role">): boolean {
  return user.role === "ADMIN";
}

/** Permanently deleting a website-created Dashboard site (and its linked Tracker/BOQ/Operations BOQ data) - Admin only. */
export function canDeleteDashboardSite(user: Pick<CurrentUser, "role">): boolean {
  return user.role === "ADMIN";
}

/** Assigning a Dashboard site to a franchisee user — dashboard-sheet-sync-plan.md section 2: "Admin assigns a site to a franchisee user inside the website." */
export function canManageDashboardSiteAssignment(user: Pick<CurrentUser, "role">): boolean {
  return user.role === "ADMIN";
}

/**
 * Operations BOQ (operations-boq-handoff.md section 7): same visibility as
 * Site BOQ (BOQ_VIEW_ROLES, plan.md section 12). Everyone else has no sidebar
 * item, a 403 on the page and is refused in every action.
 */
export function canViewOpsBoq(user: Pick<CurrentUser, "role">): boolean {
  return BOQ_VIEW_ROLES.includes(user.role);
}

/**
 * Edit any Operations BOQ cell, add a row, rename/delete an added row — Admin
 * and the existing OPERATIONS role only (the doc's "new Operations role" already
 * exists in the Role enum). Other roles that can view are read-only.
 */
export function canEditOpsBoq(user: Pick<CurrentUser, "role">): boolean {
  return OPS_BOQ_EDIT_ROLES.includes(user.role);
}

/**
 * Assigning people to Dashboard tasks (the "Team" page of a website-created
 * site) — Admin only (plan.md section 12). What an assigned person can then
 * open/edit is decided per task in dashboard-access.ts.
 */
export function canAssignDashboardTasks(user: Pick<CurrentUser, "role">): boolean {
  return user.role === "ADMIN";
}

// ---------------------------------------------------------------------------
// Store onboarding -> KYC -> payment -> LOI e-sign (plan.md section 13). Role
// sets live in role-access.ts. Role mapping (decided 2026-11-13, existing roles
// reused): Sales creates; Legal reviews KYC + prepares the LOI; Accounts
// verifies payment; Management countersigns; Admin can do everything.
// ---------------------------------------------------------------------------

export function canViewOnboardingModule(user: Pick<CurrentUser, "role">): boolean {
  return ONBOARDING_VIEW_ROLES.includes(user.role);
}

export function canCreateOnboarding(user: Pick<CurrentUser, "role">): boolean {
  return ONBOARDING_CREATE_ROLES.includes(user.role);
}

export function canReviewKyc(user: Pick<CurrentUser, "role">): boolean {
  return KYC_REVIEW_ROLES.includes(user.role);
}

export function canReviewPayment(user: Pick<CurrentUser, "role">): boolean {
  return PAYMENT_REVIEW_ROLES.includes(user.role);
}

export function canPrepareLoi(user: Pick<CurrentUser, "role">): boolean {
  return LOI_PREPARE_ROLES.includes(user.role);
}

export function canCompanySign(user: Pick<CurrentUser, "role">): boolean {
  return COMPANY_SIGN_ROLES.includes(user.role);
}

/** Admin-only: delete an onboarding, retry/reconcile e-sign, e-sign events, email templates. */
export function canManageOnboardingAdmin(user: Pick<CurrentUser, "role">): boolean {
  return user.role === "ADMIN";
}

/**
 * A franchisee reaches only their own onboarding (P1-03); staff in
 * ONBOARDING_VIEW_ROLES see the list to work their queue (Sales is further
 * scoped to its own rows in onboarding/search.ts).
 */
export function canViewOnboarding(
  user: Pick<CurrentUser, "role" | "id">,
  onboarding: { franchiseeUserId: string }
): boolean {
  if (isExternalRole(user.role)) return onboarding.franchiseeUserId === user.id;
  return ONBOARDING_VIEW_ROLES.includes(user.role);
}

// --- Site Expense (docs/site-expense/site-expense-handoff.md section 4) ---
// Pure role checks; the role sets live in role-access.ts. Every Server Action
// and Route Handler must call these on the server, not just hide UI.

/** Any /site-expense page: 403 for everyone else. */
export function canViewSiteExpense(user: Pick<CurrentUser, "role">): boolean {
  return SITE_EXPENSE_VIEW_ROLES.includes(user.role);
}

/** Submit a new expense. */
export function canSubmitSiteExpense(user: Pick<CurrentUser, "role">): boolean {
  return SITE_EXPENSE_SUBMIT_ROLES.includes(user.role);
}

/** Tick / untick an approver slot (the slot itself must also be linked to this user). */
export function canApproveSiteExpense(user: Pick<CurrentUser, "role">): boolean {
  return SITE_EXPENSE_APPROVE_ROLES.includes(user.role);
}

/** Received, Pay Type, Token fields, final Budget Category, proof, Token, Contracts, Godown. */
export function canManageSiteExpenseAccounts(user: Pick<CurrentUser, "role">): boolean {
  return SITE_EXPENSE_ACCOUNTS_ROLES.includes(user.role);
}

/** Settings (categories, approver slots, option lists, site access), edit/delete any expense. */
export function canAdminSiteExpense(user: Pick<CurrentUser, "role">): boolean {
  return SITE_EXPENSE_ADMIN_ROLES.includes(user.role);
}

/**
 * Which expense rows this user may see in the Entry Desk and site ledgers
 * (handoff section 4): office roles (approver / accounts / admin) see all,
 * a supervisor sees only the entries they created, a read-only viewer sees
 * none of the row-level pages (dashboards and reports only).
 */
export function siteExpenseScope(user: Pick<CurrentUser, "role">): ExpenseScope {
  if (canApproveSiteExpense(user) || canManageSiteExpenseAccounts(user) || canAdminSiteExpense(user)) return "ALL";
  if (canSubmitSiteExpense(user)) return "OWN";
  return "NONE";
}

/**
 * Overview and Reports are read-only roll-ups. Everyone who may open the module
 * sees the company-wide picture (a read-only Viewer included); only a
 * supervisor is limited, to the entries they created themselves.
 */
export function siteExpenseReportScope(user: Pick<CurrentUser, "role">): "ALL" | "OWN" {
  return siteExpenseScope(user) === "OWN" ? "OWN" : "ALL";
}

/**
 * The site Budget tab sums every approved entry of a site, so it is for roles
 * that may see all rows (a supervisor would otherwise learn about entries that
 * are not theirs). Editing it (project info, Expected, categories) is Admin only.
 */
export function canViewSiteExpenseBudget(user: Pick<CurrentUser, "role">): boolean {
  return siteExpenseScope(user) === "ALL";
}

/**
 * The Token (a day's "send this money" list) is for the office roles that see
 * every entry: Accounts, Admin and approvers (read-only for approvers). A
 * supervisor never sees it. Recording Given amounts and typing vendor / misc
 * lines is Accounts' job.
 */
export function canViewSiteExpenseToken(user: Pick<CurrentUser, "role">): boolean {
  return siteExpenseScope(user) === "ALL";
}

export function canEditSiteExpenseToken(user: Pick<CurrentUser, "role">): boolean {
  return canManageSiteExpenseAccounts(user);
}

/**
 * Contracts and Godown (handoff section 4: "Accounts: Token, Contracts,
 * Godown"). Every role that sees all entries may look; recording is Accounts /
 * Admin; deleting a contract is Admin only. A supervisor sees neither.
 */
export function canViewSiteExpenseContracts(user: Pick<CurrentUser, "role">): boolean {
  return siteExpenseScope(user) === "ALL";
}

export function canEditSiteExpenseContracts(user: Pick<CurrentUser, "role">): boolean {
  return canManageSiteExpenseAccounts(user);
}

export function canDeleteSiteExpenseContract(user: Pick<CurrentUser, "role">): boolean {
  return canAdminSiteExpense(user);
}

export function canViewSiteExpenseGodown(user: Pick<CurrentUser, "role">): boolean {
  return siteExpenseScope(user) === "ALL";
}

export function canEditSiteExpenseGodown(user: Pick<CurrentUser, "role">): boolean {
  return canManageSiteExpenseAccounts(user);
}
