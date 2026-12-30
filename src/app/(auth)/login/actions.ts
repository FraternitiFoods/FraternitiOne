"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { db, ensureDbAwake } from "@/lib/db";
import { verifyPassword, requireUser } from "@/lib/auth";
import { createSession, deleteSession } from "@/lib/session";
import { writeAuditEvent } from "@/lib/audit";
import { isCompanyEmployee, isExternalRole, landingPathForRole, MY_ATTENDANCE_PATH } from "@/lib/role-access";
import { normalizeMobile } from "@/lib/attendance/mobile";
import { createRateLimiter } from "@/lib/onboarding/chat-rate-limit";
import { headers } from "next/headers";
import { isTrackerAppUserAgent } from "@/lib/tracker-app";

const LoginSchema = z.object({
  identifier: z.string().trim().toLowerCase().min(1, { message: "Enter your email or username." }),
  password: z.string().min(1, { message: "Password is required." }),
  next: z.string().optional(),
});

export type LoginState = { error?: string } | undefined;

// P1-02: email+password login needs rate limiting and lockout. Mirrors the
// mobile PIN pattern already shipped (plan.md section 16) — 5 consecutive
// wrong attempts locks the account for 15 minutes, resetting on a correct
// login. Step 0 confirmed no such lockout existed before this section.
// Per-IP cap on top of the per-account lockout. Generous on purpose: supervisors on one mobile carrier can share an IP.
// Best effort per server instance (in-memory), the per-account lockout below is the hard limit.
const ipLimiter = createRateLimiter(60, 15 * 60 * 1000);
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000;

export async function login(
  _prevState: LoginState,
  formData: FormData
): Promise<LoginState> {
  const parsed = LoginSchema.safeParse({
    identifier: formData.get("identifier"),
    password: formData.get("password"),
    next: formData.get("next") ?? undefined,
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { identifier, password, next } = parsed.data;

  const requestHeaders = await headers();
  // The supervisor app shows plain Hinglish errors; the browser login keeps its English messages.
  const inApp = isTrackerAppUserAgent(requestHeaders.get("user-agent"));
  const ip = requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (!ipLimiter.check(ip)) return { error: "Bahut zyada koshish. Thodi der baad dobara try karo. / Too many attempts, try again later." };

  await ensureDbAwake();
  // A supervisor types their mobile any way they like ("+91 98765 43210"); it is stored as a 10-digit username.
  const mobile = normalizeMobile(identifier);
  const user = await db.user.findFirst({
    where: { OR: [{ email: identifier }, { username: identifier }, ...(mobile ? [{ username: mobile }] : [])] },
  });

  // Someone who typed an email or username is office staff, so they get the English messages even in the app.
  const hinglish = inApp && !/[a-z@]/i.test(identifier);

  if (user && user.loginLockedUntil && user.loginLockedUntil > new Date()) {
    return {
      error: hinglish
        ? "Bahut galat try ho gaye. 15 minute baad dobara karo ya manager ko call karo."
        : "Too many wrong attempts. This account is locked for 15 minutes — try again later.",
    };
  }

  const passwordOk =
    !!user && !!user.isActive && !!user.passwordHash && (await verifyPassword(password, user.passwordHash));

  if (!passwordOk) {
    // Only a real, active, password-set account can actually be locked out —
    // an unknown email still gets the same generic message (don't leak which
    // case it was), but there's no row to increment a counter on.
    if (user && user.isActive) {
      // Atomic DB-level increment, not read-then-write — concurrent wrong
      // guesses (a scripted brute-force attempt) can't race and undercount
      // toward the lockout threshold.
      const updated = await db.user.update({
        where: { id: user.id },
        data: { loginFailedAttempts: { increment: 1 } },
        select: { loginFailedAttempts: true },
      });
      if (updated.loginFailedAttempts >= MAX_FAILED_ATTEMPTS) {
        await db.user.update({
          where: { id: user.id },
          data: { loginLockedUntil: new Date(Date.now() + LOCKOUT_DURATION_MS) },
        });
      }
    }
    return { error: hinglish ? "Number ya password galat hai." : "Incorrect email/username or password." };
  }

  // An office employee in the Android app only marks attendance there, so they stay logged in like a supervisor. Admins keep the normal 7 days.
  const appEmployee = inApp && isCompanyEmployee(user);

  // The three writes do not depend on each other, so they run together (fewer database round trips = faster login).
  // The counter reset is skipped in the usual case where there is nothing to reset.
  await Promise.all([
    user.loginFailedAttempts !== 0 || user.loginLockedUntil
      ? db.user.update({ where: { id: user.id }, data: { loginFailedAttempts: 0, loginLockedUntil: null } })
      : null,
    createSession(user.id, user.role, appEmployee && user.role !== "ADMIN"),
    writeAuditEvent(db, {
      actor: { id: user.id, name: user.name, email: user.email, role: user.role },
      entityType: "User",
      entityId: user.id,
      action: "LOGIN",
    }),
  ]);

  // A franchisee's landing depends on their onboarding status, which login
  // doesn't load — send them via `/` (RootPage knows it) instead of another query.
  const destination = appEmployee ? MY_ATTENDANCE_PATH : next && next.startsWith("/") ? next : isExternalRole(user.role) ? "/" : landingPathForRole(user.role);
  redirect(destination);
}

export async function logout(): Promise<void> {
  const user = await requireUser();

  await writeAuditEvent(db, {
    actor: user,
    entityType: "User",
    entityId: user.id,
    action: "LOGOUT",
  });

  await deleteSession();
  redirect("/login");
}
