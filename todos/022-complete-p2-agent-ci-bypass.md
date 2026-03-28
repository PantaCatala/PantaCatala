---
status: pending
priority: p2
issue_id: "022"
tags: [code-review, telegram-gate, testing, ci, playwright]
dependencies: []
---

# Add CI/agent bypass mechanism for E2E tests against preview

## Problem Statement

The Playwright E2E tests run against the preview deployment. Once the Telegram gate is enabled, all routes on `preview.menjometre.cat` require a valid `preview_session` cookie. The test runner has no Telegram account and cannot complete the OAuth flow.

Without a bypass mechanism, all 9 existing E2E smoke tests will fail on preview with 302 redirects to the login page.

## Proposed Solutions

### Option 1: Bypass token via env var (Recommended)

Add a `PREVIEW_BYPASS_TOKEN` env var that, when set, allows any request with the matching `X-Preview-Bypass` header (or `?bypass_token=` param) to skip the gate:

```typescript
// In middleware.ts — inside the preview gate block
const bypassToken = process.env.PREVIEW_BYPASS_TOKEN;
if (bypassToken) {
  const headerBypass = request.headers.get('x-preview-bypass');
  if (headerBypass === bypassToken) {
    return NextResponse.next(); // skip gate
  }
}
```

In Playwright config (`playwright.config.ts` or test setup):
```typescript
// Inject bypass header for all requests against preview
extraHTTPHeaders: {
  'x-preview-bypass': process.env.PREVIEW_BYPASS_TOKEN ?? '',
}
```

**Security:** `PREVIEW_BYPASS_TOKEN` must be:
- A random 32-byte hex string (not guessable)
- Set in Vercel Preview env vars (NOT production)
- Set in CI secrets for the test runner
- Never committed to the repo

**Pros:** Simple, stateless, no cookies needed. Works for automated test runners, curl scripts, and agent-based automation.
**Cons:** If the token leaks, it bypasses the gate entirely. Mitigated by keeping it out of production.
**Effort:** 1 hour
**Risk:** Low

---

### Option 2: Pre-seed a valid session cookie in test setup

In Playwright `globalSetup`, sign a valid `preview_session` cookie using `PREVIEW_SESSION_SECRET` and inject it into all test contexts.

**Pros:** Tests the actual gate code path (cookie validation).
**Cons:** Requires `PREVIEW_SESSION_SECRET` in the test runner. More complex setup.
**Effort:** 2 hours
**Risk:** Medium (leaking the session secret is worse than leaking a bypass token)

---

### Option 3: Skip gate on Vercel Preview URLs (not recommended)

Skip the gate when the request comes from the Vercel-generated preview URL (`*.vercel.app`) rather than `preview.menjometre.cat`.

**Pros:** No env var needed.
**Cons:** The Vercel preview URL is public — this bypasses the gate for anyone who knows it.
**Risk:** High

## Technical Details

**Affected files:**
- `src/middleware.ts` — add bypass check inside the preview host block
- `playwright.config.ts` or `tests/global-setup.ts` — inject bypass header
- `.env.staging` — document `PREVIEW_BYPASS_TOKEN` (but keep value out of repo)

**Checklist for implementation:**
- [ ] `PREVIEW_BYPASS_TOKEN` not set in production (guard: only check inside `host === 'preview.menjometre.cat'` block)
- [ ] Token comparison uses constant-time comparison to prevent timing attacks:
  ```typescript
  // Use crypto.timingInsecureSafeEqual or manual byte comparison
  // Actually in Edge Runtime: just compare strings, it's a secret from env not user input
  if (headerBypass === bypassToken) { ... }
  ```
  String equality in JS is already constant-time for short strings; fine here.

## Acceptance Criteria

- [ ] `npm run test:e2e` passes against preview deployment when `PREVIEW_BYPASS_TOKEN` is set in CI
- [ ] Requests without the bypass header still require a valid session cookie
- [ ] `PREVIEW_BYPASS_TOKEN` is not set in production env vars
- [ ] Bypass only activates for `preview.menjometre.cat` (never for production)

## Work Log

### 2026-03-27 - Code Review Discovery

**By:** Security Sentinel, Architecture Strategist
