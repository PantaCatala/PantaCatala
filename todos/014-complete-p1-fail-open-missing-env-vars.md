---
status: pending
priority: p1
issue_id: "014"
tags: [code-review, security, telegram-gate, deployment]
dependencies: []
---

# Fail closed (503) when Telegram gate env vars are missing

## Problem Statement

The plan currently states: "Fails open if env vars missing on preview — document as known risk." The Security Sentinel flagged this as HIGH severity: if `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHANNEL_ID`, or `PREVIEW_SESSION_SECRET` are missing from the Vercel Preview environment (due to misconfiguration, secret rotation, or accidental deletion), the gate silently disappears and the preview becomes publicly accessible.

For a preview gate, this defeats the entire purpose. The correct behavior is to fail closed and surface the misconfiguration loudly.

## Findings

- Security Sentinel: "HIGH severity — fail-open defeats the purpose of the gate entirely"
- Architecture Strategist: "Fail closed on missing HMAC secret — return 503, log structured error, never allow-through"
- Pattern Consistency: Existing codebase pattern in `src/app/api/feedback/route.ts` lines 26-31: env var checks at top of handler, return 500 if missing. Auth gate should follow same pattern.

## Proposed Solutions

### Option 1: Guard in middleware — return 503 for preview host if secret missing (Recommended)

```typescript
// In middleware, inside the preview host block
if (host === 'preview.menjometre.cat') {
  const secret = process.env.PREVIEW_SESSION_SECRET;
  const botToken = process.env.TELEGRAM_BOT_TOKEN;

  if (!secret || !botToken) {
    // Gate is broken — fail closed, never allow through
    console.error('[preview-gate] Missing required env vars: PREVIEW_SESSION_SECRET or TELEGRAM_BOT_TOKEN');
    return new NextResponse('Preview gate misconfigured', { status: 503 });
  }
  // ... rest of gate logic
}
```

**Pros:** Gate broken = site broken for preview users → immediately visible → forces fix. Follows existing codebase pattern.
**Cons:** Preview becomes a 503 during misconfiguration window.
**Effort:** 30 min
**Risk:** Low

---

### Option 2: Fail-closed with diagnostic page

Redirect to `/auth/login?error=misconfigured` instead of 503, showing a human-readable "Preview gate is not configured" message.

**Pros:** Better UX during misconfiguration.
**Cons:** Could be confused with a normal auth failure. Also requires the login page to handle the `misconfigured` error param.
**Effort:** 1 hour
**Risk:** Low

## Technical Details

**Affected files:**
- `src/middleware.ts` — add env var guard at top of preview host block
- `src/lib/telegram-auth.ts` — optional: add a `validatePreviewGateConfig()` function that can be called at startup

**Note on Vercel Preview env var isolation:** Vercel Preview environments do NOT inherit env vars from Production. All four required vars must be explicitly configured in the Vercel dashboard → Settings → Environment Variables → Preview. This is a common deployment mistake (from `docs/solutions/integration-issues/supabase-rls-vercel-preview-empty-data.md`).

## Acceptance Criteria

- [ ] If `PREVIEW_SESSION_SECRET` is missing, preview returns 503 (not 200)
- [ ] If `TELEGRAM_BOT_TOKEN` is missing, preview returns 503 (not 200)
- [ ] Error is logged to Vercel logs with a clear message identifying which var is missing
- [ ] Production routes are unaffected (guard only runs inside the preview host block)

## Work Log

### 2026-03-27 - Code Review Discovery

**By:** Security Sentinel (HIGH), Architecture Strategist
