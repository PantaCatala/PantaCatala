---
status: pending
priority: p1
issue_id: "040"
tags: [code-review, migration, deployment, indexes]
dependencies: []
---

# `20260327000002b_explorer_indexes.sql` will fail if applied via `supabase migration up`

## Problem Statement

`CREATE INDEX CONCURRENTLY` cannot run inside a transaction block. `supabase migration up` wraps all migrations in a single transaction. `20260327000002b_explorer_indexes.sql` uses `CONCURRENTLY` on all 3 indexes — this will throw `ERROR: CREATE INDEX CONCURRENTLY cannot run inside a transaction block` and halt the migration run, potentially rolling back the preceding `002` and `003` migrations.

The file header documents the manual apply command, but placing it in the numbered migration sequence creates a dangerous trap.

## Findings

- `supabase/migrations/20260327000002b_explorer_indexes.sql` — in-sequence migration file containing CONCURRENTLY indexes
- Header comment says to apply manually with `psql -c`, but `migration up` will try to run it too
- File named `002b` — sits between `002` and `003` in execution order

Source: migration-reviewer (P1-C).

## Proposed Solution

**Option A — Move to a manual apply script outside migrations/** (recommended)
- Move to `scripts/apply-explorer-indexes.sh` with the three `psql -c` commands
- Reference in deployment checklist and `CLAUDE.md`
- Pros: Can never be accidentally run in a transaction
- Cons: Must be documented in deploy runbook

**Option B — Convert to non-CONCURRENTLY with IF NOT EXISTS**
- Remove `CONCURRENTLY` keyword; add `IF NOT EXISTS` so reruns are safe
- Pros: Works with `migration up`
- Cons: Briefly locks source table during index creation (acceptable during low-traffic deploy)

For a 19.5M row `grants` table, Option B's lock window is ~1-3 minutes. Option A is safer for production.

## Technical Details

- **File**: `supabase/migrations/20260327000002b_explorer_indexes.sql`

## Acceptance Criteria

- [ ] `supabase migration up` runs to completion without error on a clean DB
- [ ] All 3 indexes (`idx_grants_explorer_dept_year`, `idx_grants_explorer_finalitat_year`, `idx_contracts_explorer_cpv`) are created on production

## Work Log

- 2026-03-28: Identified by migration-reviewer reviewing MR !43
