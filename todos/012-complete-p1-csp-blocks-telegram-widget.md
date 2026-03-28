---
status: complete
priority: p1
issue_id: "012"
tags: [code-review, security, csp, telegram-gate]
dependencies: []
---

# Fix CSP to allow Telegram Login Widget on /auth/login

## Problem Statement

The current `next.config.ts` applies `X-Frame-Options: DENY`, `frame-ancestors: none`, and a `script-src` that does not include `telegram.org` to all non-API routes. The Telegram Login Widget requires:
- `script-src` to include `https://telegram.org` (widget JS)
- `frame-src` to include `https://oauth.telegram.org` (widget iframe)

Without this fix, the login page renders but the widget is silently blocked by the browser. **This is a hard launch blocker — the feature cannot work at all.**

## Findings

- `next.config.ts` lines 61-73: global headers include `X-Frame-Options: DENY` and `frame-ancestors: none`
- `next.config.ts` lines 76-84: `script-src 'self' 'unsafe-inline' https://va.vercel-scripts.com` — telegram.org absent
- Confirmed by: Security Sentinel, Architecture Strategist, TypeScript Reviewer, Pattern Consistency agent
- The plan already documents this fix (CSP patch section), but it must be implemented before the feature can be tested

## Proposed Solutions

### Option 1: Path-scoped header override for /auth/:path* (Recommended)

Add a new `headers()` entry in `next.config.ts` with `source: '/auth/:path*'` BEFORE the catch-all block:

```typescript
{
  source: '/auth/:path*',
  headers: [
    { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
    {
      key: 'Content-Security-Policy',
      value:
        "default-src 'self'; " +
        "script-src 'self' 'unsafe-inline' https://telegram.org https://va.vercel-scripts.com; " +
        "frame-src https://oauth.telegram.org; " +
        "connect-src 'self' https://va.vercel-scripts.com; " +
        "img-src 'self' data: https://t.me https://*.telegram.org; " +
        "style-src 'self' 'unsafe-inline';",
    },
  ],
},
```

**Pros:** Minimal blast radius — relaxed CSP only on auth routes. Production and all other preview routes retain strict CSP.
**Cons:** Requires ordering care — must precede the `/((?!api/).*)` catch-all block.
**Effort:** 30 min
**Risk:** Low

---

### Option 2: Add telegram.org to global script-src

Add `https://telegram.org` to the existing global CSP `script-src` directive.

**Pros:** Simpler — one change.
**Cons:** Widens the CSP for the entire site (including production). Unnecessary exposure.
**Effort:** 15 min
**Risk:** Medium (unnecessary CSP relaxation on production)

## Technical Details

**Affected files:**
- `next.config.ts` — headers configuration

**Note:** In Next.js, header blocks are evaluated in order. The `/auth/:path*` source must appear BEFORE the `'/((?!api/).*)` catch-all block, otherwise the catch-all fires first and overrides are ignored.

## Acceptance Criteria

- [ ] Telegram Login Widget script loads on `/auth/login` (no CSP violation in browser console)
- [ ] Widget iframe renders correctly (`oauth.telegram.org` not blocked)
- [ ] All non-auth routes on preview retain `X-Frame-Options: DENY` and original strict CSP
- [ ] Production routes unaffected (gate only activates for preview host)
- [ ] `npm run build` passes

## Work Log

### 2026-03-27 - Code Review Discovery

**By:** Code Review (Security Sentinel, Architecture Strategist, Pattern Consistency agents)

**Actions:**
- Confirmed existing CSP in `next.config.ts` blocks telegram.org
- Identified that `X-Frame-Options: DENY` + `frame-ancestors: none` blocks the widget iframe
- Plan already documents the fix — this todo tracks implementation
