---
status: pending
priority: p2
issue_id: "029"
tags: [code-review, security, telegram-gate, middleware]
dependencies: []
---

# Auth path whitelist too broad: use /auth/ not /auth

## Problem Statement

The gate whitelist check uses:
```typescript
if (pathname.startsWith('/auth') || pathname.startsWith('/api/auth')) {
```

`pathname.startsWith('/auth')` also matches:
- `/authorize`
- `/authoring`
- `/authentication-guide`
- `/author/[slug]` (if such routes are added in future)

Any route prefixed with `/auth` — not just the login page — would bypass the gate entirely. For a gate, this is a security regression.

## Proposed Solution

Use explicit paths or trailing-slash prefix:

```typescript
// Option A: explicit path list (recommended — no ambiguity)
const GATE_BYPASS_PATHS = [
  '/auth/login',
  '/api/auth/telegram/callback',
];
if (GATE_BYPASS_PATHS.some(p => pathname === p || pathname.startsWith(p + '/'))) {
  return NextResponse.next();
}

// Option B: trailing slash ensures it's a directory prefix
if (pathname === '/auth/login' || pathname.startsWith('/auth/') || pathname.startsWith('/api/auth/')) {
  return NextResponse.next();
}
```

Option A is safer — it only bypasses the exact routes needed, not any future `/auth/*` additions.

## Technical Details

**Affected files:**
- `src/middleware.ts` (or `src/lib/telegram-gate.ts` if extracted per todo-025)

## Acceptance Criteria

- [ ] `/auth/login` bypasses the gate (needed for the widget page)
- [ ] `/api/auth/telegram/callback` bypasses the gate (needed for the OAuth callback)
- [ ] Hypothetical `/authorize` would NOT bypass the gate
- [ ] `/auth/login/extra` also bypasses (allows sub-routes if needed in future)

## Work Log

### 2026-03-27 - Code Review Discovery

**By:** TypeScript Reviewer
