import { NextRequest, NextResponse } from "next/server";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { checkTelegramGate } from "./lib/telegram-gate";

/**
 * Edge middleware: Telegram preview gate + rate limiting (Upstash Redis).
 *
 * CSP is handled via static headers in next.config.ts.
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
  "/api/xarxa": "standard",
  "/api/export": "export",
  "/api/feedback": "sensitive",
  "/api/auth/telegram/callback": "sensitive",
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
// Main middleware handler
// ---------------------------------------------------------------------------

export async function middleware(request: NextRequest) {
  const host = request.headers.get("host") ?? "";

  // Block Vercel auto-generated preview URLs — only canonical hostname is gated
  if (host.endsWith(".vercel.app")) {
    return new NextResponse("Access via preview.menjometre.cat only", {
      status: 403,
    });
  }

  // Telegram gate — preview host only
  if (host === "preview.menjometre.cat") {
    const gateResponse = await checkTelegramGate(request);
    if (gateResponse) return gateResponse;
  }

  // Block pressupostos and politica on production (page + API routes)
  // Use positive host check — every other host (preview, localhost, staging) passes through.
  if (host === "menjometre.cat") {
    const BLOCKED_PATHS = [
      "/pressupostos",
      "/politica",
      "/api/politica",
      "/api/politics",
      "/api/politician",
      "/api/og/politician",
    ];
    const { pathname } = request.nextUrl;
    if (BLOCKED_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/"))) {
      return NextResponse.rewrite(new URL("/not-found", request.url));
    }
  }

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
