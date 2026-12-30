import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import {
  ATTENDANCE_PATH,
  attendanceHome,
  isAttendanceOnlyRole,
  isAttendancePath,
  isCompanyEmployee,
  isOfferLetterOnlyRole,
  needsOnboardingPortal,
  OFFER_LETTER_PATH,
  ONBOARDING_WELCOME_PATH,
  seesOnlyAttendance,
} from "@/lib/role-access";
import { logout } from "@/app/(auth)/login/actions";
import { isTrackerAppUserAgent } from "@/lib/tracker-app";
import { AppSidebar } from "@/components/app-sidebar";
import { Button } from "@/components/ui/button";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  // Every route under this layout requires an authenticated user — this is
  // the real (database-backed) check; src/proxy.ts only does an optimistic
  // cookie-presence check before the request even gets here.
  const user = await requireUser();

  const requestHeaders = await headers();
  const pathname = requestHeaders.get("x-pathname") ?? ""; // set by proxy.ts on every page request
  const inApp = isTrackerAppUserAgent(requestHeaders.get("user-agent"));

  // Company attendance: an employee may always open Attendance, whatever their role is otherwise limited to. Inside the Android
  // app it is also the only thing they see.
  const atMyAttendance = isCompanyEmployee(user) && isAttendancePath(pathname);
  const onlyAttendance = seesOnlyAttendance(user, inApp);
  if (onlyAttendance && inApp && pathname && !atMyAttendance) redirect(attendanceHome(user));

  // A franchisee mid-onboarding belongs in the /onboarding portal. login()
  // already routes them there; this is the backstop for a stale bookmark or
  // back button. `onboardingStatus` rides on requireUser()'s own query (no
  // extra round trip per navigation).
  if (!atMyAttendance && needsOnboardingPortal(user.role, user.onboardingStatus)) {
    redirect(ONBOARDING_WELCOME_PATH);
  }

  // HR works in Offer Letter only: any other staff page sends them back there. (Other modules also 403 HR on their own checks; this covers Dashboard, Users and the rest.)
  if (isOfferLetterOnlyRole(user.role) && !atMyAttendance) {
    if (pathname && pathname !== OFFER_LETTER_PATH && !pathname.startsWith(`${OFFER_LETTER_PATH}/`)) redirect(OFFER_LETTER_PATH);
  }

  // Site Supervisors work in Attendance only (same backstop as HR above).
  if (isAttendanceOnlyRole(user.role)) {
    if (pathname && !isAttendancePath(pathname)) redirect(ATTENDANCE_PATH);
  }

  return (
    <div className="min-h-screen bg-muted/30">
      <AppSidebar name={user.name} role={user.role} companyAttendance={user.companyAttendance} onlyAttendance={onlyAttendance} />
      <form action={logout} className="fixed top-3 right-4 z-50 hidden sm:block">
        <Button type="submit" variant="outline" size="sm" className="h-7 px-2 text-xs">
          Sign out
        </Button>
      </form>
      <main className="min-h-screen px-4 py-4 sm:py-8 sm:pr-8 sm:pl-[15rem]">
        <div className="mx-auto max-w-6xl">{children}</div>
      </main>
    </div>
  );
}
