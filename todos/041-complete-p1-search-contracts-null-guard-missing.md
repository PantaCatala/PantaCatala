---
status: pending
priority: p1
issue_id: "041"
tags: [code-review, sql, migration, correctness, ilike]
dependencies: []
---

# NULL guard missing before `replace()` in `search_contracts_records`

## Problem Statement

`search_grants_records` correctly wraps the ILIKE escape chain in a `CASE WHEN p_search IS NULL` guard. `search_contracts_records` calls `replace(replace(replace(p_search, ...)))` directly without the guard. When the length check above nulls `p_search` (inputs > 200 chars), the escape produces NULL via `replace(NULL, ...)`, and the CIF-branch predicate `e.cif = upper(p_search)` also evaluates to NULL — causing wrong or empty results for long search inputs.

This is also an inconsistency that will confuse future maintainers copying the pattern.

## Findings

**grants version** (correct):
```sql
v_search_escaped := CASE
  WHEN p_search IS NULL THEN NULL
  ELSE replace(replace(replace(p_search, '\', '\\'), '%', '\%'), '_', '\_')
END;
```

**contracts version** (missing guard):
```sql
v_search_escaped := replace(replace(replace(p_search, '\', '\\'), '%', '\%'), '_', '\_');
```

File: `supabase/migrations/20260327000002_explorer_matviews_rpcs.sql:167`

Sources: security-sentinel, kieran-typescript-reviewer, migration-reviewer, performance-oracle — all four reviewers flagged this.

## Proposed Solution

Mirror the grants version's CASE guard in `search_contracts_records`:
```sql
v_search_escaped := CASE
  WHEN p_search IS NULL THEN NULL
  ELSE replace(replace(replace(p_search, '\', '\\'), '%', '\%'), '_', '\_')
END;
```

If the migration is already applied, create a `CREATE OR REPLACE FUNCTION` migration.

## Acceptance Criteria

- [ ] `search_contracts_records(p_search := repeat('x', 201), p_limit := 1)` returns rows without error
- [ ] Pattern mirrors `search_grants_records` exactly

## Work Log

- 2026-03-28: Identified by 4 independent review agents on MR !43
