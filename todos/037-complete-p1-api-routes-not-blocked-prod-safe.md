---
status: pending
priority: p1
issue_id: "037"
tags: [code-review, security, middleware, prod-safe, api]
dependencies: []
---

# API routes under /api/politica, /api/politics, /api/politician not blocked on production

## Problem Statement

The `feat/prod-safe` plan blocks page routes (`/pressupostos/*`, `/politica/*`) via middleware but leaves the backing API routes fully accessible on `menjometre.cat`. The middleware BLOCKED_PATHS only covers page routes, not:

- `/api/politica/carrecs`
- `/api/politica/personal-eventual`
- `/api/politics`
- `/api/politician/[name]`
- `/api/politician/[name]/vincles`
- `/api/politician/[name]/declarations`
- `/api/og/politician`

A user (or bot) can call these directly on production and receive full politician salary, scoring, party affiliation, and BORME data — regardless of the page-level 404 block.

## Findings

- Security Sentinel: **High severity** — "The page-level block provides no protection at all since the data backing the page is exposed via a different path prefix."
- The `/api/politics` route has `Access-Control-Allow-Origin: *` — any external site can scrape it.
- Agent Native Reviewer confirms: these API routes are not behind any host check.

**Affected files:**
- `src/middleware.ts` — BLOCKED_PATHS missing API prefixes
- `src/app/api/politica/` — carrecs, personal-eventual routes
- `src/app/api/politics/` — full politician datasets
- `src/app/api/politician/` — individual politician + vincles + declarations

## Proposed Solutions

### Option A: Extend BLOCKED_PATHS in middleware (recommended — minimal diff)
Add API paths to the existing block:

```typescript
const BLOCKED_PATHS = [
  "/pressupostos",
  "/politica",
  "/api/politica",
  "/api/politics",
  "/api/politician",
  "/api/og/politician",
];
```

**Pros:** One-line change, same pattern, rebase-safe.
**Cons:** Fragile — any new API route under these domains requires manual addition.
**Effort:** Small | **Risk:** Low

### Option B: Invert the logic — allow-list instead of block-list
Block everything except known public routes:

```typescript
const PUBLIC_API_PATHS = ["/api/search", "/api/entity", "/api/top", "/api/stats", ...];
if (host === "menjometre.cat" && pathname.startsWith("/api/")) {
  if (!PUBLIC_API_PATHS.some(p => pathname.startsWith(p))) {
    return new NextResponse(null, { status: 404 });
  }
}
```

**Pros:** Future-proof — new routes are blocked by default.
**Cons:** More invasive, risk of blocking legitimate API routes.
**Effort:** Medium | **Risk:** Medium

### Option C: Supabase RLS on politicians/party_scores tables
Add RLS policy that only allows reads when the request comes from the preview host (via Supabase service key check).

**Pros:** Defense in depth, blocks even direct DB access.
**Cons:** Complex — requires passing host context to Supabase, breaking the stateless API pattern.
**Effort:** Large | **Risk:** High

## Recommended Action

**Option A** for immediate fix. Document in middleware with a comment listing all covered API prefixes so future engineers don't miss adding new routes.

## Acceptance Criteria

- [ ] `curl https://menjometre.cat/api/politica/carrecs` → 404
- [ ] `curl https://menjometre.cat/api/politics` → 404
- [ ] `curl https://menjometre.cat/api/politician/joan-test` → 404
- [ ] `curl https://menjometre.cat/api/og/politician` → 404
- [ ] `curl https://preview.menjometre.cat/api/politica/carrecs` → 200 (preview unaffected)

## Work Log

- 2026-03-28: Identified by security-sentinel agent during plan review. Blocks merge of `feat/prod-safe` plan.
