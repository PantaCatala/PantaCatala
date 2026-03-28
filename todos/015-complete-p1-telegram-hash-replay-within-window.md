---
status: pending
priority: p1
issue_id: "015"
tags: [code-review, security, telegram-gate, auth, upstash]
dependencies: []
---

# Add one-time-use token cache to prevent replay within the 5-minute window

## Problem Statement

The `auth_date` freshness check (300s) prevents replaying a token captured more than 5 minutes ago, but within that window a valid Telegram callback URL can be replayed multiple times to create unlimited 7-day session cookies. Since Upstash Redis is already available (used for rate limiting), we can add a one-time-use nonce cache.

An attacker who captures the callback URL (via Referer header, browser history, or a malicious page open in the same browser tab) can replay it as many times as they like within the 300-second window.

## Findings

- Security Sentinel: "HIGH — no replay protection within the 5-minute window. Each replay produces an independently valid 7-day session cookie."
- Upstash Redis is already configured via `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` in the middleware for rate limiting
- The Telegram `hash` parameter is unique per auth attempt — it can serve as the one-time-use token ID

## Proposed Solutions

### Option 1: Store used hash values in Upstash Redis with 300s TTL (Recommended)

```typescript
// src/app/api/auth/telegram/callback/route.ts
import { Redis } from '@upstash/redis';

const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL!,
  token: process.env.UPSTASH_REDIS_REST_TOKEN!,
});

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const params = Object.fromEntries(searchParams);

  // 1. auth_date check
  if (!isAuthDateFresh(params.auth_date)) return /* ... */;

  // 2. HMAC verify
  const valid = await verifyTelegramHash(params, ...);
  if (!valid) return new Response('Forbidden', { status: 403 });

  // 3. One-time-use: check if this hash has been used already
  const nonceCacheKey = `tg_auth_used:${params.hash}`;
  const alreadyUsed = await redis.set(nonceCacheKey, '1', {
    ex: MAX_AUTH_AGE_SECONDS,  // 300s TTL
    nx: true,                   // SET if Not eXists — atomic check-and-set
  });
  if (alreadyUsed === null) {
    // Key already existed — this hash was already used
    return NextResponse.redirect(new URL('/auth/login?error=replayed', request.url));
  }

  // 4. getChatMember + set cookie
}
```

The `SET ... NX` command is atomic — it sets the key only if it doesn't exist and returns null if the key already existed. This prevents the TOCTOU race where two concurrent requests with the same hash both check "not used" before either sets the flag.

**Pros:** Atomic, uses existing Upstash infrastructure, O(1) overhead (~5ms Redis RTT, only on login not on every request).
**Cons:** Requires Upstash to be configured on Preview (already needed for rate limiting). Adds ~5ms to login flow.
**Effort:** 1 hour
**Risk:** Low

---

### Option 2: Skip replay protection (accept the risk)

For a preview gate with a small audience, replay attacks require the attacker to capture a callback URL AND the target must be a channel member. Accept this risk and document it.

**Pros:** No additional complexity.
**Cons:** Security gap remains. Contradicts P1 severity classification.
**Effort:** 0
**Risk:** Medium

---

### Option 3: Shorter auth_date window (60s)

Reduce `MAX_AUTH_AGE_SECONDS` to 60. Doesn't prevent within-window replay but reduces the window.

**Pros:** Simpler than Redis approach.
**Cons:** Doesn't solve the replay problem — just shrinks the window. Still technically replayable.
**Effort:** 5 min
**Risk:** Low (but incomplete fix)

## Technical Details

**Affected files:**
- `src/app/api/auth/telegram/callback/route.ts` — add Redis nonce check
- Note: `@upstash/redis` is already a dependency (`package.json`) — no new packages needed

**Key: `tg_auth_used:{hash}`** — prefix ensures no collision with rate limit keys (`rl:*`)

**TTL = `MAX_AUTH_AGE_SECONDS`** — the hash expires from cache at exactly the same time it would expire from auth_date validation, so no stale cache entries accumulate.

## Acceptance Criteria

- [ ] A Telegram callback URL can only be used once within its 300-second validity window
- [ ] Second use of the same URL within the window redirects to `/auth/login?error=replayed`
- [ ] Redis `SET NX` used (atomic — no race condition between concurrent requests)
- [ ] Cache TTL set to `MAX_AUTH_AGE_SECONDS` (300s)
- [ ] Login flow still works correctly on first use

## Work Log

### 2026-03-27 - Code Review Discovery

**By:** Security Sentinel (HIGH)
