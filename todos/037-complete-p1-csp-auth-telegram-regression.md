---
status: pending
priority: p1
issue_id: "037"
tags: [code-review, security, csp, telegram, auth]
dependencies: []
---

# CSP regression: auth-specific block removed, Telegram Login Widget will break

## Problem Statement

MR !43 removes the `/auth/:path*` CSP override block from `next.config.ts`. The new catch-all `/((?!api/).*)`  does NOT allow `https://telegram.org` scripts or `https://oauth.telegram.org` frames. The Telegram Login Widget at `/auth/login` will silently fail to load in production — auth is effectively broken.

## Findings

**Removed block** (`next.config.ts`):
```ts
{
  source: "/auth/:path*",
  headers: [
    { key: "X-Frame-Options", value: "SAMEORIGIN" },
    { key: "Content-Security-Policy",
      value: "...script-src ... https://telegram.org ...; frame-src https://oauth.telegram.org; ..."
    }
  ]
}
```

**New catch-all** allows only `https://va.vercel-scripts.com` in `script-src` — Telegram widget script is blocked. `frame-src` is absent entirely.

Source: security-sentinel review.

## Proposed Solution

**Option A — Re-add the auth-specific block before the catch-all** (recommended)
- Pros: Minimal, restores exact prior behavior
- Cons: None
- Effort: Small

```ts
{
  source: "/auth/:path*",
  headers: [
    { key: "X-Frame-Options", value: "SAMEORIGIN" },
    {
      key: "Content-Security-Policy",
      value: "default-src 'self'; " +
        "script-src 'self' 'unsafe-inline' https://telegram.org https://va.vercel-scripts.com; " +
        "frame-src https://oauth.telegram.org; " +
        "connect-src 'self' https://va.vercel-scripts.com; " +
        "img-src 'self' data: https://t.me https://*.telegram.org; " +
        "style-src 'self' 'unsafe-inline'; base-uri 'self'; form-action 'self'",
    }
  ]
}
```

Must be placed BEFORE the `/((?!api/).*)`  catch-all.

## Technical Details

- **File**: `next.config.ts`
- **Component**: CSP headers

## Acceptance Criteria

- [ ] `/auth/login` loads Telegram widget in browser without CSP errors
- [ ] `frame-src https://oauth.telegram.org` present in response headers for `/auth/*`
- [ ] Build passes

## Work Log

- 2026-03-28: Identified by security-sentinel review of MR !43
