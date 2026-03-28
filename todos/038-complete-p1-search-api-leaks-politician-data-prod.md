---
status: pending
priority: p1
issue_id: "038"
tags: [code-review, security, search, prod-safe, api]
dependencies: ["037"]
---

# /api/search returns politician data on production (client-side filter is not a security control)

## Problem Statement

The plan filters politician results in `SearchAutocomplete.tsx` (client-side). The `/api/search` route is unmodified and returns `type: "politician"` results on `menjometre.cat`. Client-side filtering is a UX control, not a data access control.

Anyone can call `GET https://menjometre.cat/api/search?q=joan` and enumerate politicians by name prefix — bypassing the client-side filter entirely.

## Findings

- Security Sentinel: **Medium severity** — "Client-side filtering is not a security control. The data has already been transmitted to the client before the filter runs."
- Code Simplicity Reviewer: "The filter belongs in `/api/search/route.ts`, gated on the same host check. The client component needs no change at all."
- Kieran TypeScript Reviewer: agreed the client filter is "the wrong layer" — should be at API level.

**Root:** `src/app/api/search/route.ts:17-24` — runs `politicians` table query unconditionally, no host check.

## Proposed Solutions

### Option A: Add host check in /api/search (recommended)

```typescript
// src/app/api/search/route.ts
export async function GET(request: NextRequest) {
  const host = request.headers.get("host") ?? "";
  const isProd = host === "menjometre.cat";
  const q = request.nextUrl.searchParams.get("q") ?? "";
  // ...
  const [entityResult, politicianResult] = await Promise.all([
    supabase.from("entities")...,
    isProd ? Promise.resolve({ data: [] }) : supabase.from("politicians")...,
  ]);
}
```

SearchAutocomplete.tsx: **no change needed** (filter removed, API handles it).

**Pros:** Server-side enforcement, single source of truth, no client change.
**Effort:** Small | **Risk:** Low

### Option B: Extend middleware BLOCKED_PATHS to include /api/search (wrong — breaks entity search)

Blocks the whole endpoint. Not viable.

### Option C: Separate /api/search/politicians endpoint, block it in middleware

Splits the endpoint. More surgical but adds complexity.

**Effort:** Medium | **Risk:** Medium

## Recommended Action

**Option A** — add `isProd` check directly in the search route. Remove the proposed `SearchAutocomplete.tsx` filter change (no longer needed).

## Acceptance Criteria

- [ ] `curl "https://menjometre.cat/api/search?q=joan"` → no `type: "politician"` in response
- [ ] `curl "https://preview.menjometre.cat/api/search?q=joan"` → includes politician results
- [ ] Search autocomplete on production shows no politician results (via API change, not component filter)
- [ ] `SearchAutocomplete.tsx` has no filter logic (clean)

## Work Log

- 2026-03-28: Identified by security-sentinel and code-simplicity-reviewer. Blocks merge of `feat/prod-safe` plan.
