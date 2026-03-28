---
status: pending
priority: p2
issue_id: "020"
tags: [code-review, security, telegram-gate, csrf, cookies]
dependencies: []
---

# Use SameSite=Strict instead of Lax for preview session cookie

## Problem Statement

The plan uses `SameSite=Lax` for the `preview_session` cookie. `Lax` allows the cookie to be sent on top-level navigation GETs from external sites (e.g., clicking a link from another website). `Strict` would require the request to originate from the same site, providing stronger CSRF protection.

For a preview gate, there is no legitimate cross-site navigation case — users only access `preview.menjometre.cat` by typing the URL or bookmarking it, not by being linked from external sites. `SameSite=Strict` provides better protection with no UX cost.

## Proposed Solution

In `src/lib/telegram-auth.ts`, change the cookie `SameSite` attribute:

```typescript
// Before
response.headers.set(
  'Set-Cookie',
  `preview_session=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${COOKIE_MAX_AGE}`
);

// After
response.headers.set(
  'Set-Cookie',
  `preview_session=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${COOKIE_MAX_AGE}`
);
```

**Note:** `SameSite=Strict` means if a user clicks a shared preview link from Slack/email/another tab, the cookie won't be sent on the first navigation and they'll get redirected to login once, then immediately redirected back. This is acceptable for a preview gate.

If the UX impact is considered too harsh, `SameSite=Lax` is an acceptable fallback. Document the decision.

## Technical Details

**Affected files:**
- `src/lib/telegram-auth.ts` (or wherever `Set-Cookie` is constructed)

## Acceptance Criteria

- [ ] `preview_session` cookie uses `SameSite=Strict`
- [ ] Cookie is still `HttpOnly; Secure`
- [ ] Cookie still has correct `Max-Age` and `Path=/`

## Work Log

### 2026-03-27 - Code Review Discovery

**By:** Security Sentinel
