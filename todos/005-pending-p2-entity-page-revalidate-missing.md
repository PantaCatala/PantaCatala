---
status: pending
priority: p2
issue_id: "005"
tags: [code-review, performance]
dependencies: []
---

# Entity page missing `revalidate` — 17 queries per page view

## Problem Statement

The entity page has no `export const revalidate` setting. Every page view hits the DB with 17 parallel queries. With 75% mobile traffic, this is a connection pool exhaustion risk.

Other pages use `revalidate = 60` (ISR caching). Entity data only changes during sync runs.

**Flagged by:** Performance oracle

## Proposed Solutions

Add `export const revalidate = 60;` to the entity page. This was already there before this branch (checking git history) — it may have been accidentally removed.

- **Effort:** Small (1 line)
- **Risk:** None — entity data is already eventually consistent

## Acceptance Criteria

- [ ] Entity page has `export const revalidate = 60;`
- [ ] Verify with `curl -w "ttfb: %{time_starttransfer}s"` that second load is faster
