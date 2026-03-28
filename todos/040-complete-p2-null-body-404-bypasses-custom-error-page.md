---
status: pending
priority: p2
issue_id: "040"
tags: [code-review, ux, middleware, prod-safe]
dependencies: []
---

# null body 404 in middleware bypasses Next.js custom not-found.tsx page

## Problem Statement

The proposed block returns:

```typescript
return new NextResponse(null, { status: 404 });
```

This sends a blank HTTP 404 response. It does **not** render the Next.js `not-found.tsx` page. If the app has a branded 404 experience, users who hit a blocked URL will see a blank white page instead of a proper error page.

## Findings

- Kieran TypeScript Reviewer: Medium — "If the app has a branded 404 page, this will silently bypass it."
- Note: performance-oracle confirms `new NextResponse(null, { status: 404 })` is the fastest response option (no body, no serialization) — so there is a real trade-off between performance and UX.

**Check if `src/app/not-found.tsx` exists:**
```bash
find src/app -name "not-found.tsx" | head -3
```

## Proposed Solutions

### Option A: Keep null body (acceptable if no custom 404 page)

If `src/app/not-found.tsx` does not exist or is minimal, a blank 404 is fine. Users rarely bookmark WIP preview-only routes.

**Effort:** None | **Risk:** None

### Option B: Rewrite to app's /404 route (recommended if custom 404 exists)

```typescript
return NextResponse.rewrite(new URL("/not-found", request.url));
```

This renders the Next.js not-found page while preserving the original URL in the browser. Slightly more expensive (internal subrequest) but correct UX.

**Effort:** Trivial | **Risk:** Low

### Option C: Redirect to homepage

```typescript
return NextResponse.redirect(new URL("/", request.url), 307);
```

Avoids the blank page, but changes the URL. Not ideal for a 404.

## Recommended Action

First check if `not-found.tsx` exists with meaningful content. If yes, use Option B. If not, Option A is fine.

## Acceptance Criteria

- [ ] `not-found.tsx` checked — if branded, middleware uses `NextResponse.rewrite` not null body
- [ ] Blocked URLs show consistent error experience on production

## Work Log

- 2026-03-28: Identified by kieran-typescript-reviewer.
