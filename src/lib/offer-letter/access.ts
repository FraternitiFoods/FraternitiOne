import "server-only";

import { forbidden } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { OFFER_LETTER_ROLES } from "@/lib/role-access";
import type { CurrentUser } from "@/lib/session";

export function canUseOfferLetter(user: Pick<CurrentUser, "role">): boolean {
  return OFFER_LETTER_ROLES.includes(user.role);
}

/** Top of every Offer Letter page: 403 for everyone who is not Admin or HR. */
export async function requireOfferLetterUser(): Promise<CurrentUser> {
  const user = await requireUser();
  if (!canUseOfferLetter(user)) forbidden();
  return user;
}

/** Top of every Server Action / Route Handler of the module: throws so the caller gets an error, not a redirect. */
export async function requireOfferLetterActor(): Promise<CurrentUser> {
  const user = await requireUser();
  if (!canUseOfferLetter(user)) throw new Error("You do not have permission to use Offer Letter.");
  return user;
}
