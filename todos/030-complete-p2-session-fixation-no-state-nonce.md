---
status: pending
priority: p2
issue_id: "030"
tags: [code-review, security, telegram-gate, csrf, session-fixation]
dependencies: []
---

# Add state/nonce parameter to prevent session fixation via GET callback

## Problem Statement

The Telegram Login Widget redirect callback uses GET with no `state` parameter. This creates a **session fixation variant**: an attacker who is a valid channel member can craft a callback URL with their own valid Telegram auth payload and trick a victim into visiting it (via a phishing link, open redirect, or Referer header). On callback success, the victim's browser receives a session cookie binding them to the **attacker's** Telegram UID.

For a preview gate, the practical impact is limited (the attacker authenticates the victim as themselves, giving the victim access they'd get anyway by joining the channel). But it's a documented CSRF/fixation pattern that's simple to mitigate.

**Attack flow:**
1. Attacker (valid member) completes Telegram auth → captures callback URL with their own `hash, id, auth_date`
2. Attacker tricks victim into visiting that URL within 5 minutes
3. Victim's browser processes the callback → gets a cookie with attacker's `uid`
4. Victim is "logged in" as attacker

## Proposed Solution

### Option 1: CSRF state cookie (Recommended — standard OAuth pattern)

Before redirecting to the Telegram Widget, set a short-lived `__Host-tg-state` cookie with a random nonce. On callback, verify the nonce is present:

```typescript
// On login page load (or in a GET /auth/state endpoint)
const nonce = crypto.randomUUID();
// Set cookie: __Host-tg-state=<nonce>; HttpOnly; Secure; SameSite=Strict; Max-Age=600; Path=/

// In callback handler — verify state
const stateCookie = request.cookies.get('__Host-tg-state')?.value;
if (!stateCookie) {
  return NextResponse.redirect(new URL('/auth/login?error=csrf', request.url));
}
// Clear the state cookie on successful verification
```

The `__Host-` cookie prefix enforces `Secure` and `Path=/` — the browser rejects setting it if either is missing.

**Note:** The Telegram Login Widget's `data-auth-url` does not support a `state` parameter natively (unlike OAuth 2.0 redirect URIs). The nonce must be conveyed via a cookie rather than a URL parameter.

**Pros:** Standard CSRF mitigation pattern. `__Host-` prefix adds extra binding.
**Cons:** Requires generating the nonce server-side before the login page renders, or via a small JS call on page load.
**Effort:** 1 hour

---

### Option 2: Accept the risk (document it)

For a dev preview with a small audience of known channel members, a session fixation attack is very low likelihood. Document the gap and accept it.

**Pros:** No additional complexity.
**Cons:** Leaves a documented security gap.
**Risk:** Low (practical impact minimal for a small preview gate)

## Technical Details

**Affected files:**
- `src/app/auth/login/page.tsx` — generate nonce, set cookie on page load or via a server action
- `src/app/api/auth/telegram/callback/route.ts` — verify state cookie, clear it on success

## Acceptance Criteria

- [ ] Callback route verifies presence of `__Host-tg-state` cookie
- [ ] Missing state cookie redirects to `/auth/login?error=csrf`
- [ ] State cookie cleared after successful authentication
- [ ] Normal login flow (user who just visited the login page) still works

## Work Log

### 2026-03-27 - Code Review Discovery

**By:** Security Sentinel (MEDIUM)
