---
status: pending
priority: p2
issue_id: "032"
tags: [code-review, security, existing-bug, api, ilike, dos]
dependencies: []
---

# Escape ILIKE wildcard characters (%, _) in user search inputs

## Problem Statement

**This is an existing bug in the codebase, not part of the Telegram gate feature.** Discovered during the security review of the gate plan.

Several API routes pass user-provided search strings directly into PostgreSQL `ILIKE` patterns without escaping `%` and `_`:

- `src/app/api/entity/[identifier]/grants/route.ts` — `sanitize()` strips commas/parens/newlines but NOT `%` or `_`
- `src/app/api/contracts/route.ts` — similar
- Politician routes (`/api/politician/[name]/route.ts`, `/vincles/route.ts`, `/declarations/route.ts`) — pass normalized values directly into ILIKE

When a user sends `gq=%`, PostgreSQL must evaluate `value ILIKE '%%'` against every row — a full table scan equivalent. On the 19.5M grants table, a single request with `gq=%` can take seconds. This is a DoS vector accessible to any visitor.

## Proposed Fix

Escape `%` and `_` in all user input before building ILIKE patterns:

```typescript
function escapeLike(input: string): string {
  return input.replace(/[\\%_]/g, '\\$&');
}

// Usage (PostgREST with explicit escape char):
.ilike('entity_name', `%${escapeLike(query)}%`)
// Note: verify PostgREST supports escape char; otherwise use RPC with SQL ESCAPE clause
```

**PostgREST ILIKE with escape:** PostgREST does not directly expose the SQL `ESCAPE` clause through its filter API. The safest fix is to use an RPC function for search, or to escape at the application layer and accept that `%` in a search term won't work as a wildcard (which is the correct behavior — users shouldn't be able to inject wildcards).

## Affected Routes

Read each file before patching to confirm exact usage:

- `src/app/api/entity/[identifier]/grants/route.ts` — `sanitize()` function
- `src/app/api/contracts/route.ts` — search param handling
- `src/app/api/politician/[name]/route.ts`
- `src/app/api/politician/[name]/vincles/route.ts`
- `src/app/api/politician/[name]/declarations/route.ts`

## Acceptance Criteria

- [ ] Search for `%` returns empty results (not a full-table match)
- [ ] Search for `__` returns only entities with double-underscore in name (not any 2-char match)
- [ ] Normal search (e.g. "ajuntament") still works correctly
- [ ] No 5xx errors for special character inputs

## Work Log

### 2026-03-27 - Code Review Discovery

**By:** Security Sentinel (MEDIUM) — found during Telegram gate review
