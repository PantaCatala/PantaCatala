---
status: pending
priority: p2
issue_id: "018"
tags: [code-review, security, telegram-gate, rate-limiting, upstash]
dependencies: []
---

# Add callback route to rate limiter under 'sensitive' tier

## Problem Statement

The Telegram callback route (`/api/auth/telegram/callback`) makes an outbound HTTP call to `api.telegram.org/getChatMember` on every invocation. Without rate limiting, an attacker who can generate valid Telegram auth payloads (or replay within the 5-minute window, before todo-015 is fixed) could spam the callback endpoint to:

1. Exhaust Telegram Bot API rate limits (global 30 requests/second limit per bot)
2. Inflate Vercel Edge function invocation costs
3. Brute-force the channel membership check with different user IDs

The existing middleware applies rate limiting by IP via Upstash Redis with `ROUTE_TIERS`. The callback route must be added to the `'sensitive'` tier (tightest limits).

## Findings

- Security Sentinel: "No rate limit on callback endpoint — can exhaust Telegram Bot API and inflate costs"
- Performance Oracle: "getChatMember is an external HTTP call; unbounded traffic is a cost risk"
- The existing `src/middleware.ts` already has a `ROUTE_TIERS` map and Upstash rate limiting logic

## Proposed Solution

In `src/middleware.ts`, add the callback path to the sensitive tier:

```typescript
// Existing ROUTE_TIERS (example — read actual file for current structure)
const ROUTE_TIERS: Record<string, RateLimitTier> = {
  '/api/feedback': 'sensitive',
  '/api/auth/telegram/callback': 'sensitive',  // ADD THIS
  // ... other routes
};
```

If the rate limiter uses prefix matching, ensure `/api/auth/telegram/callback` is covered.

**Sensitive tier limits** (verify current config in middleware.ts):
- Typical: 5-10 requests per minute per IP
- Appropriate: 3 requests per 5 minutes per IP (login attempts)

## Technical Details

**Affected files:**
- `src/middleware.ts` — add `/api/auth/telegram/callback` to ROUTE_TIERS under 'sensitive'

**Read the current ROUTE_TIERS definition in middleware.ts before implementing** to match the exact format used.

**Note on middleware gate interaction:** The preview gate check runs BEFORE the rate limiter in the middleware. Since `/api/auth/*` is whitelisted (bypasses the gate), it still reaches the rate limiter. Verify the order is: gate whitelist → rate limit → allow.

## Acceptance Criteria

- [ ] `/api/auth/telegram/callback` included in `ROUTE_TIERS` under 'sensitive' tier
- [ ] Rate limit applied per IP (not per user — user isn't authenticated yet at this point)
- [ ] Legitimate users (1 login attempt) not affected
- [ ] Rate limit response is 429 with appropriate message

## Work Log

### 2026-03-27 - Code Review Discovery

**By:** Security Sentinel, Performance Oracle
