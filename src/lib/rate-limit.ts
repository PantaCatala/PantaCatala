import { NextRequest } from "next/server";

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

interface RateLimitConfig {
  windowMs: number;
  max: number;
}

/**
 * In-memory rate limiter — fallback for local development only.
 *
 * In production (Vercel serverless), each cold start resets the Map,
 * so this provides no real protection. Use Upstash Redis for production
 * rate limiting via Edge Middleware (src/middleware.ts).
 */
const store = new Map<string, RateLimitEntry>();

const CLEANUP_INTERVAL = 5 * 60 * 1000;
let lastCleanup = Date.now();

function cleanup() {
  const now = Date.now();
  if (now - lastCleanup < CLEANUP_INTERVAL) return;
  lastCleanup = now;
  for (const [key, entry] of store) {
    if (now > entry.resetAt) store.delete(key);
  }
}

/** Pre-defined rate limit tiers */
export const RATE_LIMITS = {
  /** High-traffic read endpoints: search, entity, stats, equivalencies, top */
  standard: { windowMs: 60 * 1000, max: 60 } as RateLimitConfig,
  /** Expensive endpoints: export (bulk data) */
  export: { windowMs: 60 * 1000, max: 10 } as RateLimitConfig,
  /** Sensitive write endpoints: feedback, whistleblower */
  sensitive: { windowMs: 60 * 60 * 1000, max: 5 } as RateLimitConfig,
} as const;

/** True when Upstash Redis is configured and Edge Middleware handles rate limiting. */
const REDIS_ENABLED = !!(
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
);

/**
 * Extract client IP from request headers.
 * On Vercel, x-real-ip is set by the trusted edge network.
 */
export function getClientIp(request: NextRequest): string {
  return (
    request.headers.get("x-real-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown"
  );
}

/**
 * Check if a request should be rate limited.
 * @returns null if allowed, or a Response (429) if rate limited.
 *
 * When Upstash Redis is configured, this is a no-op (Edge Middleware
 * already enforced the limit). Acts as fallback for local dev only.
 */
export function rateLimit(
  request: NextRequest,
  endpoint: string,
  config: RateLimitConfig,
): Response | null {
  // Skip in-memory check when Redis middleware is active
  if (REDIS_ENABLED) return null;

  cleanup();

  const ip = getClientIp(request);
  const key = `${ip}:${endpoint}`;
  const now = Date.now();
  const entry = store.get(key);

  if (!entry || now > entry.resetAt) {
    store.set(key, { count: 1, resetAt: now + config.windowMs });
    return null;
  }

  entry.count++;

  if (entry.count > config.max) {
    const retryAfter = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
    return Response.json(
      { error: "Massa sol·licituds. Torna-ho a provar més tard." },
      {
        status: 429,
        headers: {
          "Retry-After": String(retryAfter),
        },
      },
    );
  }

  return null;
}
