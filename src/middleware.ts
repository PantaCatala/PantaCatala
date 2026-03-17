import { NextRequest, NextResponse } from "next/server";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

/**
 * Edge middleware: rate limiting (Upstash Redis) + nonce-based CSP.
 *
 * Runs at Vercel's edge before serverless functions.
 *
 * Rate limit env vars (optional — falls through to in-memory if missing):
 *   UPSTASH_REDIS_REST_URL
 *   UPSTASH_REDIS_REST_TOKEN
 */

// ---------------------------------------------------------------------------
// Rate limiting
// ---------------------------------------------------------------------------

const ROUTE_TIERS: Record<string, string> = {
  "/api/search": "standard",
  "/api/entity": "standard",
  "/api/top": "standard",
  "/api/stats": "standard",
  "/api/equivalencies": "standard",
  "/api/og": "standard",
  "/api/export": "export",
  "/api/feedback": "sensitive",
};

function getTier(pathname: string): string | null {
  if (ROUTE_TIERS[pathname]) return ROUTE_TIERS[pathname];
  for (const [route, tier] of Object.entries(ROUTE_TIERS)) {
    if (pathname.startsWith(route + "/")) return tier;
  }
  return null;
}

let limiters: Record<string, Ratelimit> | null = null;

function getLimiters(): Record<string, Ratelimit> | null {
  if (limiters) return limiters;

  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;

  const redis = new Redis({ url, token });

  limiters = {
    standard: new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(60, "60 s"),
      prefix: "rl:standard",
    }),
    export: new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(10, "60 s"),
      prefix: "rl:export",
    }),
    sensitive: new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(5, "3600 s"),
      prefix: "rl:sensitive",
    }),
  };

  return limiters;
}

// Duplicated from src/lib/rate-limit.ts — middleware runs in Edge Runtime
// and cannot import from Node.js modules.
function getClientIp(request: NextRequest): string {
  return (
    request.headers.get("x-real-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown"
  );
}

// ---------------------------------------------------------------------------
// CSP nonce
// ---------------------------------------------------------------------------

function generateNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}

function buildCsp(nonce: string): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' https://va.vercel-scripts.com`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    "connect-src 'self' https://va.vercel-scripts.com https://*.supabase.co https://*.supabase.in",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

// ---------------------------------------------------------------------------
// Main middleware handler
// ---------------------------------------------------------------------------

export async function middleware(request: NextRequest) {
  // --- Rate limiting (API routes only) ---
  const tier = getTier(request.nextUrl.pathname);
  if (tier) {
    const rl = getLimiters();
    if (rl) {
      const ip = getClientIp(request);
      const limiter = rl[tier];
      if (limiter) {
        const { success, reset } = await limiter.limit(
          `${ip}:${request.nextUrl.pathname}`,
        );
        if (!success) {
          const retryAfter = Math.ceil((reset - Date.now()) / 1000);
          return NextResponse.json(
            { error: "Massa sol·licituds. Torna-ho a provar més tard." },
            {
              status: 429,
              headers: { "Retry-After": String(Math.max(retryAfter, 1)) },
            },
          );
        }
      }
    }
  }

  // --- Nonce-based CSP (page routes only, not API) ---
  if (!request.nextUrl.pathname.startsWith("/api/")) {
    const nonce = generateNonce();
    const csp = buildCsp(nonce);

    const requestHeaders = new Headers(request.headers);
    requestHeaders.set("Content-Security-Policy", csp);

    const response = NextResponse.next({
      request: { headers: requestHeaders },
    });

    response.headers.set("Content-Security-Policy", csp);

    return response;
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    {
      source: "/((?!_next/static|_next/image|favicon\\.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
