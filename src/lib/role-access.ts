import type { OnboardingStatus, Role } from "@prisma/client";

/**
 * Role -> module access, in one place (plan.md section 12). Pure and
 * client-safe on purpose (no `server-only`, no DB): `permissions.ts` builds its
 * per-action checks on these sets and the sidebar uses `canSeeModule`, so the
 * menu and the server can't drift apart.
 *
 * Dashboard task assignments are NOT here — they are per-user data, not a
 * property of the role (see dashboard-access.ts).
 */

export type AppModule =
  | "dashboard"
  | "site-tracker"
  | "site-boq"
  | "operations-boq"
  | "store-onboarding"
  | "site-expense"
  | "offer-letter";

/** The one external role. Dashboard shows them only their own assigned site; no other module. */
export const EXTERNAL_ROLES: readonly Role[] = ["FRANCHISEE"];

/** Site BOQ + Operations BOQ pages: procurement, site execution and money roles. */
export const BOQ_VIEW_ROLES: readonly Role[] = [
  "ADMIN",
  "OPERATIONS",
  "PROJECT_MANAGER",
  "INTERIORS",
  "ACCOUNTS",
  "MANAGEMENT",
];

/** Edit qty / remark-size / order-tracking fields in Site BOQ. Accounts and Management are view-only here. */
export const BOQ_EDIT_ROLES: readonly Role[] = ["ADMIN", "OPERATIONS", "PROJECT_MANAGER", "INTERIORS"];

/** Create / download purchase orders: the BOQ editors plus Accounts. */
export const PO_ROLES: readonly Role[] = [...BOQ_EDIT_ROLES, "ACCOUNTS"];

/** Operations BOQ cell/row edits (unchanged from before this section). */
export const OPS_BOQ_EDIT_ROLES: readonly Role[] = ["ADMIN", "OPERATIONS"];

/** Site Tracker status/assignee/remark/evidence-add. Everyone else internal is view-only. */
export const TRACKER_EDIT_ROLES: readonly Role[] = ["ADMIN", "OPERATIONS", "PROJECT_MANAGER", "INTERIORS"];

/**
 * Store Onboarding staff pages (/store-onboarding, /signing): every role that
 * has an action in the flow. Sales creates and sees only its own rows; Legal
 * reviews KYC and prepares the LOI; Accounts verifies payment; Management
 * countersigns. Everyone else is hidden + 403. The franchisee uses their own
 * portal (/onboarding), not these pages.
 */
export const ONBOARDING_VIEW_ROLES: readonly Role[] = ["ADMIN", "SALES", "LEGAL", "ACCOUNTS", "MANAGEMENT"];

/** Create a store onboarding (Sales owns the relationship). */
export const ONBOARDING_CREATE_ROLES: readonly Role[] = ["ADMIN", "SALES"];

/** Accept / request changes on a franchisee's KYC. */
export const KYC_REVIEW_ROLES: readonly Role[] = ["ADMIN", "LEGAL"];

/** Verify the franchisee's payment proof. */
export const PAYMENT_REVIEW_ROLES: readonly Role[] = ["ADMIN", "ACCOUNTS"];

/** Generate / edit / release the LOI. */
export const LOI_PREPARE_ROLES: readonly Role[] = ["ADMIN", "LEGAL"];

/** Company countersignature on the LOI. */
export const COMPANY_SIGN_ROLES: readonly Role[] = ["ADMIN", "MANAGEMENT"];

/**
 * Site Expense (docs/site-expense/site-expense-handoff.md section 4). ADMIN
 * only for now (owner decision, 2026-12-07). The handoff's five roles are kept
 * as separate sets so widening later is an edit here, no migration:
 *   Supervisor -> SUBMIT, Approver -> APPROVE, Accounts -> ACCOUNTS,
 *   Viewer -> VIEW only. Which existing Role plays Supervisor/Approver
 *   (e.g. PROJECT_MANAGER, MANAGEMENT) is still to be decided.
 */
export const SITE_EXPENSE_VIEW_ROLES: readonly Role[] = ["ADMIN"];

/** Fill the New Expense form (limited to their sites via SiteExpenseSiteAccess; Admin sees all). */
export const SITE_EXPENSE_SUBMIT_ROLES: readonly Role[] = ["ADMIN"];

/** Tick / untick their own approver slot in the Entry Desk. */
export const SITE_EXPENSE_APPROVE_ROLES: readonly Role[] = ["ADMIN"];

/** Received, Pay Type, Token fields, final Budget Category, payment proof, Token, Contracts, Godown. */
export const SITE_EXPENSE_ACCOUNTS_ROLES: readonly Role[] = ["ADMIN"];

/** Settings, categories, approver slots, edit/delete any expense. */
export const SITE_EXPENSE_ADMIN_ROLES: readonly Role[] = ["ADMIN"];

/** Offer Letter Generator (docs/offer-letter/offer-letter-plan.md): Admin and HR only. Never franchisees. */
export const OFFER_LETTER_ROLES: readonly Role[] = ["ADMIN", "HR"];

/** HR works in Offer Letter only: no Dashboard, Site Tracker or any other module, and they land on /offer-letter. */
export function isOfferLetterOnlyRole(role: Role): boolean {
  return role === "HR";
}

export function isExternalRole(role: Role): boolean {
  return EXTERNAL_ROLES.includes(role);
}

export function canSeeModule(role: Role, module: AppModule): boolean {
  switch (module) {
    case "dashboard":
      return !isOfferLetterOnlyRole(role);
    case "site-tracker":
      return !isExternalRole(role) && !isOfferLetterOnlyRole(role);
    case "site-boq":
    case "operations-boq":
      return BOQ_VIEW_ROLES.includes(role);
    case "store-onboarding":
      return ONBOARDING_VIEW_ROLES.includes(role);
    case "site-expense":
      return SITE_EXPENSE_VIEW_ROLES.includes(role);
    case "offer-letter":
      return OFFER_LETTER_ROLES.includes(role);
  }
}

/**
 * A franchisee whose store onboarding is not finished (no LOI Complete yet)
 * works in the /onboarding portal instead of the staff app. A franchisee with
 * no onboarding record (e.g. assigned straight to a Dashboard site) is not
 * affected.
 */
export function needsOnboardingPortal(role: Role, onboardingStatus: OnboardingStatus | null | undefined): boolean {
  return isExternalRole(role) && !!onboardingStatus && onboardingStatus !== "LOI_COMPLETE";
}

/**
 * Where a user lands after login / password set / visiting `/`. Roles that
 * can't see Site BOQ would 403 there. A franchisee mid-onboarding lands on the
 * onboarding portal's Welcome page.
 */
export const OFFER_LETTER_PATH = "/offer-letter";
export const ONBOARDING_WELCOME_PATH = "/onboarding/welcome";

export function landingPathForRole(role: Role, onboardingStatus?: OnboardingStatus | null): string {
  if (needsOnboardingPortal(role, onboardingStatus)) return ONBOARDING_WELCOME_PATH;
  if (isOfferLetterOnlyRole(role)) return OFFER_LETTER_PATH;
  return canSeeModule(role, "site-boq") ? "/site-boq" : "/dashboard";
}
