---
status: pending
priority: p1
issue_id: "013"
tags: [code-review, security, telegram-gate, auth]
dependencies: []
---

# Add auth_date expiry check to Telegram callback (permanently valid tokens)

## Problem Statement

The Telegram Login Widget's `hash` parameter alone does not expire — it is a valid HMAC of the user's data indefinitely. Without an `auth_date` freshness check, any intercepted or captured callback URL remains a permanently valid credential for issuing preview session cookies.

The current plan mentions `MAX_AUTH_AGE_SECONDS = 300` but the TypeScript Reviewer identified this is missing from the actual callback logic — the `auth_date` field is never validated in the proposed callback route code.

## Findings

- TypeScript Reviewer (P0): "Missing `auth_date` expiry check — without it, tokens are permanently valid"
- Best Practices Researcher: Telegram recommends rejecting `auth_date` older than 86400 seconds (24h); for a gate, 300s is tighter and appropriate
- Security Sentinel: "300-second freshness window — LOW, but worth tightening to 60s"
- The constant `MAX_AUTH_AGE_SECONDS = 300` is defined in `telegram-auth.ts` but the callback route must explicitly call `isAuthDateFresh()` before processing

## Proposed Solutions

### Option 1: Add isAuthDateFresh() call as first check in callback (Recommended)

```typescript
// src/app/api/auth/telegram/callback/route.ts
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const params = Object.fromEntries(searchParams);

  // Step 1: auth_date freshness check FIRST (before any crypto — cheapest check)
  if (!params.auth_date || !isAuthDateFresh(params.auth_date)) {
    return NextResponse.redirect(new URL('/auth/login?error=expired', request.url));
  }

  // Step 2: HMAC verification
  const valid = await verifyTelegramHash(params, process.env.TELEGRAM_BOT_TOKEN!);
  if (!valid) return new Response('Forbidden', { status: 403 });

  // ... rest of callback
}
```

Where `isAuthDateFresh` is defined in `telegram-auth.ts`:
```typescript
export const MAX_AUTH_AGE_SECONDS = 300;

export function isAuthDateFresh(authDate: string): boolean {
  const ts = parseInt(authDate, 10);
  if (isNaN(ts)) return false;
  const ageSeconds = Math.floor(Date.now() / 1000) - ts;
  return ageSeconds >= 0 && ageSeconds <= MAX_AUTH_AGE_SECONDS;
}
```

**Pros:** Correct per Telegram spec. Auth_date check is cheap (pure arithmetic) — run it before the expensive HMAC.
**Cons:** None.
**Effort:** 30 min
**Risk:** Low

---

### Option 2: 60-second window for tighter security

Same approach but `MAX_AUTH_AGE_SECONDS = 60`. A user who opens the login page and takes longer than 60 seconds to click "Login" will get an error.

**Pros:** Tighter replay window.
**Cons:** Slightly worse UX for slow users.
**Effort:** 30 min
**Risk:** Low (minor UX impact)

## Technical Details

**Affected files:**
- `src/lib/telegram-auth.ts` — add `isAuthDateFresh()` export
- `src/app/api/auth/telegram/callback/route.ts` — call `isAuthDateFresh()` as first check

**Why auth_date before HMAC?** The auth_date check is pure arithmetic (~0.01ms). The HMAC verification involves async Web Crypto operations (~0.5ms). Run the cheap check first to fail fast on replayed/stale tokens.

## Acceptance Criteria

- [ ] `isAuthDateFresh()` implemented in `telegram-auth.ts` with `MAX_AUTH_AGE_SECONDS = 300` constant
- [ ] Callback route calls `isAuthDateFresh()` before `verifyTelegramHash()`
- [ ] Stale auth_date (>300s) redirects to `/auth/login?error=expired`
- [ ] Missing auth_date field returns 403
- [ ] Future auth_date (clock skew attack) returns 403 (`ageSeconds >= 0` check)

## Work Log

### 2026-03-27 - Code Review Discovery

**By:** TypeScript Reviewer (P0 finding), Security Sentinel, Best Practices Researcher
