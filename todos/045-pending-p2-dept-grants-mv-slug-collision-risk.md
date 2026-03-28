---
status: pending
priority: p2
issue_id: "045"
tags: [code-review, sql, migration, materialized-view, deployment]
dependencies: []
---

# `dept_grants_mv` UNIQUE INDEX on `dept_slug` will fail on slug collisions

## Problem Statement

`dept_grants_mv` has `CREATE UNIQUE INDEX ON public.dept_grants_mv (dept_slug)`. If two different department names slugify to the same string (e.g. variants differing only in diacritics), `REFRESH MATERIALIZED VIEW dept_grants_mv` will fail with a unique constraint violation, leaving the matview stale or unrefreshable.

No collision pre-check exists in the migration or deploy checklist.

## Findings

`supabase/migrations/20260327000003_dept_detail_rpcs.sql:47`:
```sql
CREATE UNIQUE INDEX dept_grants_mv_slug_idx ON public.dept_grants_mv (dept_slug);
```

Source: migration-reviewer (P2-B).

## Proposed Solution

**Step 1 — Pre-deployment check** (run on production data):
```sql
SELECT public.slugify_department(department), COUNT(DISTINCT department)
FROM grants
WHERE superseded IS NOT TRUE AND department IS NOT NULL AND is_credit IS NOT TRUE
GROUP BY 1
HAVING COUNT(DISTINCT department) > 1;
-- Expected: 0 rows
```

**Step 2 — If collisions found**: adjust `slugify_department` to add a disambiguation suffix or deduplicate department names before slugifying.

Add this check to the deployment checklist in the PR description.

## Acceptance Criteria

- [ ] Pre-check query returns 0 rows on production data before applying migration
- [ ] `REFRESH MATERIALIZED VIEW dept_grants_mv` completes successfully after first run

## Work Log

- 2026-03-28: Identified by migration-reviewer on MR !43
