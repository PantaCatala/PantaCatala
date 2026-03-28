---
status: pending
priority: p1
issue_id: "039"
tags: [code-review, sql, migration, correctness, materialized-view]
dependencies: []
---

# `slugify_department` declared IMMUTABLE but calls STABLE `unaccent()` — wrong query plans

## Problem Statement

`slugify_department` in `20260327000003_dept_detail_rpcs.sql:11` is declared `IMMUTABLE` but internally calls `public.unaccent()`, which is `STABLE` in PostgreSQL. This is explicitly incorrect: the planner may constant-fold the expression in index scans and matview builds, producing stale or wrong slugs.

The peer function `slugify_organ` in `20260328000000_organ_slug_and_detail_rpcs.sql` has a warning comment about exactly this: *"⚠️ STABLE (not IMMUTABLE): unaccent() is STABLE in Postgres."*

`dept_grants_mv` and `dept_entity_grants_mv` are built by calling `slugify_department()` — if the planner caches a wrong result, department detail pages silently return no rows.

## Findings

- `supabase/migrations/20260327000003_dept_detail_rpcs.sql:11`: `LANGUAGE sql IMMUTABLE STRICT SECURITY DEFINER`
- `supabase/migrations/20260328000000_organ_slug_and_detail_rpcs.sql` (slugify_organ): `LANGUAGE sql STABLE STRICT SECURITY DEFINER` with correct warning comment

Source: migration-reviewer, simplicity-reviewer (P3-1).

## Proposed Solution

**Option A — Change to STABLE** (recommended, 1 line)

```sql
-- Change:
LANGUAGE sql IMMUTABLE STRICT SECURITY DEFINER
-- To:
LANGUAGE sql STABLE STRICT SECURITY DEFINER
```

Add comment: `-- ⚠️  STABLE (not IMMUTABLE): unaccent() is STABLE in Postgres. Using IMMUTABLE would cause bad query plan caching.`

If the migration has already been applied to any environment, a follow-up migration is needed:
```sql
CREATE OR REPLACE FUNCTION public.slugify_department(input TEXT)
RETURNS TEXT
LANGUAGE sql STABLE STRICT SECURITY DEFINER
AS $$ ... $$;
```

## Technical Details

- **File**: `supabase/migrations/20260327000003_dept_detail_rpcs.sql:11`

## Acceptance Criteria

- [ ] `slugify_department` declared `STABLE` not `IMMUTABLE`
- [ ] Matches volatility pattern of `slugify_organ`
- [ ] Matviews rebuild correctly after change

## Work Log

- 2026-03-28: Identified by migration-reviewer and simplicity-reviewer reviewing MR !43
