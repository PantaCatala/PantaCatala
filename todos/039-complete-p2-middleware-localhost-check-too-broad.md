---
status: pending
priority: p2
issue_id: "039"
tags: [code-review, security, middleware, prod-safe]
dependencies: []
---

# middleware.ts localhost check too broad — use exact prod host instead

## Problem Statement

The proposed middleware check:

```typescript
const isPreviewOrLocal =
  host === "preview.menjometre.cat" || host.startsWith("localhost");
```

`host.startsWith("localhost")` matches `localhost.evil.com` and any other hostname beginning with "localhost". On Vercel this is not exploitable (routing rejects unknown hostnames), but it is a maintenance trap and confuses future readers.

The simplest, most correct pattern is to **block only when host is exactly `menjometre.cat`** — no allowlist needed:

```typescript
if (host === "menjometre.cat") {
  const { pathname } = request.nextUrl;
  if (BLOCKED_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/"))) {
    return new NextResponse(null, { status: 404 });
  }
}
```

Every other host (preview, localhost, staging, Vercel auto-URLs) passes through by default. No `isPreviewOrLocal` variable needed at all.

## Findings

- Security Sentinel: Medium — "Replace `host.startsWith('localhost')` with exact matches or an env flag"
- Code Simplicity Reviewer: "Block only when host === 'menjometre.cat' — this eliminates the need to maintain an allowlist"
- Simplicity reviewer also notes: local dev likely never sets `host === "menjometre.cat"` anyway, so the localhost exemption may be implicit

## Proposed Solutions

### Option A: Invert condition — block on exact prod host (recommended)

```typescript
// Block pressupostos and politica on production only
const BLOCKED_PATHS = ["/pressupostos", "/politica", /* + api paths from #037 */];
if (host === "menjometre.cat") {
  const { pathname } = request.nextUrl;
  if (BLOCKED_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/"))) {
    return new NextResponse(null, { status: 404 });
  }
}
```

**Pros:** No allowlist, self-documenting, eliminates `isPreviewOrLocal`.
**Effort:** Trivial | **Risk:** None

### Option B: Keep allowlist but make exact

```typescript
const isPreviewOrLocal =
  host === "preview.menjometre.cat" ||
  host === "localhost:3000" ||
  host === "127.0.0.1:3000";
```

**Pros:** Explicit about what is allowed.
**Cons:** Need to maintain port list across team members' dev environments.

## Recommended Action

**Option A** — invert the condition. Cleaner and requires no maintenance.

## Acceptance Criteria

- [ ] Code uses `host === "menjometre.cat"` positive check (not a negative allowlist)
- [ ] No `isPreviewOrLocal` variable in final implementation
- [ ] `host.startsWith("localhost")` does not appear in middleware

## Work Log

- 2026-03-28: Identified by security-sentinel and code-simplicity-reviewer.
