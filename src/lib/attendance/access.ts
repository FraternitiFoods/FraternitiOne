import "server-only";

import { forbidden, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { ATTENDANCE_ADMIN_ROLES, ATTENDANCE_ROLES, attendanceHome, COMPANY_ATTENDANCE_VIEW_ROLES, isCompanyEmployee } from "@/lib/role-access";
import type { CurrentUser } from "@/lib/session";
import type { AttGroup } from "./groups";

type Who = Pick<CurrentUser, "role" | "companyAttendance">;

/** May open Attendance at all: Admin, supervisors, company employees, and Management (who only look at the company side). */
export function canUseAttendance(user: Who): boolean {
  return ATTENDANCE_ROLES.includes(user.role) || COMPANY_ATTENDANCE_VIEW_ROLES.includes(user.role) || isCompanyEmployee(user);
}

/** May press Check In / Check Out for this group. (An Admin on the supervisor side also needs the "adminCanMark" setting, checked when saving.) */
export function canMarkAttendance(user: Who, group: AttGroup): boolean {
  return group === "COMPANY" ? isCompanyEmployee(user) : ATTENDANCE_ROLES.includes(user.role);
}

/** Changes anything on either side: Admin only. */
export function canAdminAttendance(user: Who): boolean {
  return ATTENDANCE_ADMIN_ROLES.includes(user.role);
}

/** May see everyone's records of a group: Admin both, Management only the company side. */
export function canViewGroup(user: Who, group: AttGroup): boolean {
  return canAdminAttendance(user) || (group === "COMPANY" && COMPANY_ATTENDANCE_VIEW_ROLES.includes(user.role));
}

/** Top of every site-side page: Admin and supervisors stay, Management and employees go to the company side, everyone else gets a 403. */
export async function requireAttendanceUser(): Promise<CurrentUser> {
  const user = await requireUser();
  if (!canUseAttendance(user)) forbidden();
  if (!ATTENDANCE_ROLES.includes(user.role)) redirect(attendanceHome(user));
  return user;
}

/** Top of every Admin-only Attendance page. A supervisor or employee gets a 403, never someone else's data. */
export async function requireAttendanceAdmin(): Promise<CurrentUser> {
  const user = await requireUser();
  if (!canAdminAttendance(user)) forbidden();
  return user;
}

/** Top of the company list pages (Today, Live Map, Review, Month, Leave): Admin and Management. */
export async function requireCompanyViewer(): Promise<{ user: CurrentUser; canEdit: boolean }> {
  const user = await requireUser();
  if (!canViewGroup(user, "COMPANY")) forbidden();
  return { user, canEdit: canAdminAttendance(user) };
}

/** Server Actions: throws (the action returns the message) instead of rendering a 403 mid-submit. */
export async function requireAttendanceAdminActor(): Promise<CurrentUser> {
  const user = await requireUser();
  if (!canAdminAttendance(user)) throw new Error("You do not have permission to do this.");
  return user;
}
