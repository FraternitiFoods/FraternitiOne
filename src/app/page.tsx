import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { isCompanyEmployee, landingPathForRole, MY_ATTENDANCE_PATH } from "@/lib/role-access";
import { isTrackerAppUserAgent } from "@/lib/tracker-app";

/**
 * Role-aware landing (plan.md section 12): roles that can't see Site BOQ
 * would 403 there, so they land on the Dashboard instead. proxy.ts sends
 * already-signed-in visitors of /login here because it can't know the role.
 */
export default async function RootPage() {
  const user = await requireUser();
  // The Android app opens here: an office employee goes straight to their check in screen.
  if (isCompanyEmployee(user) && isTrackerAppUserAgent((await headers()).get("user-agent"))) redirect(MY_ATTENDANCE_PATH);
  redirect(landingPathForRole(user.role, user.onboardingStatus));
}
