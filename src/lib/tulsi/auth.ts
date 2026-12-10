import "server-only";
import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "node:crypto";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getTulsiDb, isTulsiConfigured } from "./db";

export const TULSI_COOKIE = "tulsi_session";
const SESSION_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_FAILED = 5;
const WINDOW_MS = 15 * 60 * 1000;
export const LOGIN_ERROR = "Incorrect email or password.";
export const LOCKED_ERROR = "Too many attempts. Please try again in 15 minutes.";

const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

export type TulsiUserView = {
  id: string; email: string; name: string; mobile: string;
  alertPayout: boolean; alertSignup: boolean; alertRenewal: boolean; alertRoyaltySummary: boolean; alertStoreClosed: boolean;
};

// A real bcrypt hash of a random string, so an unknown email costs the same time as a wrong password.
const DUMMY_HASH = bcrypt.hashSync(randomBytes(16).toString("hex"), 12);

/** Returns an error message, or null after setting the session cookie. */
export async function tulsiLogin(rawEmail: string, password: string): Promise<string | null> {
  const db = getTulsiDb();
  const email = rawEmail.trim().toLowerCase();
  if (!email || !password || email.length > 200 || password.length > 200) return LOGIN_ERROR;

  const since = new Date(Date.now() - WINDOW_MS);
  const failed = await db.tulsiLoginAttempt.count({ where: { email, createdAt: { gte: since } } });
  if (failed >= MAX_FAILED) return LOCKED_ERROR;

  const user = await db.tulsiUser.findUnique({ where: { email } });
  const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok) {
    await db.tulsiLoginAttempt.create({ data: { email } });
    return LOGIN_ERROR;
  }

  await db.tulsiLoginAttempt.deleteMany({ where: { email } });
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_MS);
  await db.tulsiSession.create({ data: { tokenHash: hashToken(token), userId: user.id, expiresAt } });
  (await cookies()).set(TULSI_COOKIE, token, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/tulsi", expires: expiresAt,
  });
  return null;
}

export async function tulsiLogout(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(TULSI_COOKIE)?.value;
  if (token && isTulsiConfigured()) {
    await getTulsiDb().tulsiSession.deleteMany({ where: { tokenHash: hashToken(token) } });
  }
  jar.set(TULSI_COOKIE, "", { httpOnly: true, sameSite: "lax", path: "/tulsi", maxAge: 0 });
}

export const getTulsiUser = cache(async (): Promise<TulsiUserView | null> => {
  if (!isTulsiConfigured()) return null;
  const token = (await cookies()).get(TULSI_COOKIE)?.value;
  if (!token) return null;
  const session = await getTulsiDb().tulsiSession.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: true },
  });
  if (!session || session.expiresAt < new Date()) return null;
  const { passwordHash: _omit, createdAt: _c, updatedAt: _u, ...user } = session.user;
  void _omit; void _c; void _u;
  return user;
});

/** Every signed-in page calls this on the server. */
export async function requireTulsiUser(): Promise<TulsiUserView> {
  const user = await getTulsiUser();
  if (!user) redirect("/tulsi/login");
  return user;
}
