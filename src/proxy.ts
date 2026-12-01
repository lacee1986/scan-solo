import { NextResponse, type NextRequest } from "next/server";
import {
  isAuthEnabled,
  SESSION_COOKIE_NAME,
  sanitizeNextPath,
  verifySessionToken,
} from "@/lib/auth";

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (!isAuthEnabled()) {
    if (pathname === "/login") {
      return NextResponse.redirect(new URL("/", request.url));
    }
    return NextResponse.next();
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const authenticated = verifySessionToken(token);

  if (pathname === "/login") {
    if (authenticated) {
      const target = sanitizeNextPath(request.nextUrl.searchParams.get("next"));
      return NextResponse.redirect(new URL(target, request.url));
    }
    return NextResponse.next();
  }

  if (authenticated) {
    return NextResponse.next();
  }

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const loginUrl = new URL("/login", request.url);
  if (pathname !== "/" || search) {
    loginUrl.searchParams.set("next", `${pathname}${search}`);
  }
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: [
    // Exclude Next.js internals, static PWA assets, auth endpoints, /api/inventory
    // (supports GROCERY_API_KEY), and /api/upload (checked in the route directly so
    // proxy body buffering does not truncate >10 MB multi-photo uploads).
    "/((?!_next/static|_next/image|api/auth/|api/inventory|api/upload|favicon\\.ico|manifest\\.json|apple-touch-icon\\.png|icon-.*\\.png).*)",
  ],
};
