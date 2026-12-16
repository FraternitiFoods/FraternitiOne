import "server-only";

import { forbidden } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { ATTENDANCE_ADMIN_ROLES, ATTENDANCE_ROLES } from "@/lib/role-access";
import type { CurrentUser } from "@/lib/session";

export function canUseAttendance(user: Pick<CurrentUser, "role">): boolean {
  return ATTENDANCE_ROLES.includes(user.role);
}

export function canAdminAttendance(user: Pick<CurrentUser, "role">): boolean {
  return ATTENDANCE_ADMIN_ROLES.includes(user.role);
}

/** Top of every Attendance page: 403 for everyone who is not Admin or Site Supervisor. */
export async function requireAttendanceUser(): Promise<CurrentUser> {
  const user = await requireUser();
  if (!canUseAttendance(user)) forbidden();
  return user;
}

/** Top of every Admin-only Attendance page. A supervisor gets a 403, never someone else's data. */
export async function requireAttendanceAdmin(): Promise<CurrentUser> {
  const user = await requireUser();
  if (!canAdminAttendance(user)) forbidden();
  return user;
}

/** Server Actions: throws (the action returns the message) instead of rendering a 403 mid-submit. */
export async function requireAttendanceAdminActor(): Promise<CurrentUser> {
  const user = await requireUser();
  if (!canAdminAttendance(user)) throw new Error("Aapko ye karne ki permission nahi hai.");
  return user;
}
