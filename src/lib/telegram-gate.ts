/**
 * Telegram preview gate — extracted from middleware for testability.
 * Returns a NextResponse to short-circuit, or null to pass through.
 */

import { NextRequest, NextResponse } from "next/server";
import { verifySessionCookie, safeRedirect } from "./telegram-auth";

// Auth paths that must always be accessible (prevents redirect loop)
const AUTH_PATHS = ["/auth/login", "/api/auth/telegram/callback"];

function isAuthPath(pathname: string): boolean {
  return AUTH_PATHS.some(
    (p) => pathname === p || pathname.startsWith(p + "/")
  );
}

export async function checkTelegramGate(
  request: NextRequest
): Promise<NextResponse | null> {
  const { pathname, search } = request.nextUrl;

  // Fail closed: missing env vars → 503, never fail-open
  const secret = process.env.PREVIEW_SESSION_SECRET;
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!secret || !botToken) {
    console.error(
      "[telegram-gate] Missing required env vars: " +
        (!secret ? "PREVIEW_SESSION_SECRET " : "") +
        (!botToken ? "TELEGRAM_BOT_TOKEN" : "")
    );
    return new NextResponse("Preview gate misconfigured", { status: 503 });
  }

  // CI/agent bypass via header
  const bypassToken = process.env.PREVIEW_BYPASS_TOKEN;
  if (bypassToken && request.headers.get("x-preview-bypass") === bypassToken) {
    return null;
  }

  // Auth routes always pass through
  if (isAuthPath(pathname)) {
    return null;
  }

  // Verify session cookie
  const cookieValue = request.cookies.get("preview_session")?.value;
  const session = cookieValue ? await verifySessionCookie(cookieValue) : null;

  if (!session) {
    // API routes → 401 JSON (not HTML redirect — fetch() breaks on redirects)
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Page routes → redirect to login, preserving full path + query string
    const redirectPath = pathname + search;
    const loginUrl = new URL("/auth/login", request.url);
    loginUrl.searchParams.set("redirect", safeRedirect(redirectPath));
    return NextResponse.redirect(loginUrl);
  }

  return null; // authenticated — pass through
}
