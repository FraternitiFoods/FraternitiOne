import "server-only";

import { forbidden } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { canAdminSiteExpense, canViewSiteExpense } from "@/lib/permissions";
import type { CurrentUser } from "@/lib/session";

/** Top of every `/site-expense/*` Server Component page: the 403 gate in one place. */
export async function requireSiteExpenseUser(): Promise<CurrentUser> {
  const user = await requireUser();
  if (!canViewSiteExpense(user)) forbidden();
  return user;
}

/** Settings page: view access is not enough, it edits master data. */
export async function requireSiteExpenseAdmin(): Promise<CurrentUser> {
  const user = await requireSiteExpenseUser();
  if (!canAdminSiteExpense(user)) forbidden();
  return user;
}
