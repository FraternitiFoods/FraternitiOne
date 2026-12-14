import "server-only";

import { forbidden } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { SITE_EXPENSE_ROLES } from "@/lib/role-access";
import type { CurrentUser } from "@/lib/session";

/** The person doing something, as stored in audit / approval snapshots. */
export type Actor = { id: string | null; name: string; role: string };

export function canUseSiteExpense(user: Pick<CurrentUser, "role">): boolean {
  return SITE_EXPENSE_ROLES.includes(user.role);
}

export function actorOf(user: Pick<CurrentUser, "id" | "name" | "role">): Actor {
  return { id: user.id, name: user.name, role: user.role };
}

/** Top of every Site Expense page: 403 for everyone who is not allowed. */
export async function requireSiteExpenseUser(): Promise<CurrentUser> {
  const user = await requireUser();
  if (!canUseSiteExpense(user)) forbidden();
  return user;
}

/**
 * Top of every Server Action / Route Handler of the module. Throws (instead of redirecting)
 * so an action returns an error rather than rendering a 403 page mid-submit.
 */
export async function requireSiteExpenseActor(): Promise<Actor> {
  const user = await requireUser();
  if (!canUseSiteExpense(user)) throw new Error("Aapko Site Expense use karne ki permission nahi hai.");
  return actorOf(user);
}
