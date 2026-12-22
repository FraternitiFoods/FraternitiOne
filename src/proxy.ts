import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const SESSION_COOKIE = "fo_session";
// /app = the public download page for the supervisor Android app (opened before the app, and the login, exist on that phone).
const PUBLIC_ROUTES = new Set(["/login", "/forgot-password", "/app"]);
// /reset-password/[token] is dynamic, so it's matched by prefix below rather
// than added to the exact-match PUBLIC_ROUTES set.
// /track/[token] = the no-login PO dispatch / receiving form (emailed link; the token IS the credential).
const PUBLIC_ROUTE_PREFIXES = ["/reset-password/", "/track/"];

/**
 * Optimistic auth gate only — checks whether the session cookie is present,
 * not whether it's still valid in the database. Proxy runs on every request
 * (including prefetches), so it deliberately avoids a DB round trip here;
 * the authoritative check is `requireUser()` (see lib/auth.ts), which every
 * protected Server Component/Action calls regardless of what happens here.
 * See the Next.js Authentication guide, "Optimistic checks with Proxy".
 */
export default function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Tulsi Earnings has its own auth (src/lib/tulsi/auth.ts); this gate is for Fraterniti One only.
  if (pathname === "/tulsi" || pathname.startsWith("/tulsi/")) return NextResponse.next();

  const hasSessionCookie = Boolean(request.cookies.get(SESSION_COOKIE)?.value);
  const isPublicRoute =
    PUBLIC_ROUTES.has(pathname) ||
    PUBLIC_ROUTE_PREFIXES.some((prefix) => pathname.startsWith(prefix));

  if (!isPublicRoute && !hasSessionCookie) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  // Reset-password links are capability tokens (e.g. an admin's own invite
  // link, opened in the same browser they're already signed in on) — they
  // must stay reachable regardless of an existing session, unlike /login and
  // /forgot-password which redirect an already-authenticated visitor away.
  const isResetPasswordRoute = pathname.startsWith("/reset-password/") || pathname.startsWith("/track/") || pathname === "/app";

  if (isPublicRoute && hasSessionCookie && !isResetPasswordRoute) {
    // "/" picks the landing page by role (src/app/page.tsx) — the cookie alone
    // doesn't tell us the role, and not every role can open /site-boq.
    return NextResponse.redirect(new URL("/", request.url));
  }

  // Forwarded so requireUser() (lib/auth.ts) can send the browser back to
  // this same page after re-login, on its own DB-check failure.
  const headers = new Headers(request.headers);
  headers.set("x-pathname", pathname);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|opengraph-image.png).*)"],
};
