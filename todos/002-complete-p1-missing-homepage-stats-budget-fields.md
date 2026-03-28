---
status: complete
priority: p1
issue_id: "002"
tags: [code-review, database, data-integrity]
dependencies: []
---

# Missing migration: `get_homepage_stats()` not updated with budget transfer fields

## Problem Statement

`src/app/page.tsx` references `budget_transfer_amount` and `budget_transfer_entity_count` from the `get_homepage_stats()` RPC. But no migration updates this function or the `homepage_stats_mv` materialized view to include budget transfer columns.

Result: `stats.budgetTransferAmount` silently returns `0` (due to `?? 0` fallback), so the homepage `totalPublicFunds` figure does NOT include budget transfers despite the code's intent.

**Flagged by:** TypeScript reviewer

## Findings

- `src/app/page.tsx` destructures `budgetTransferAmount` from stats RPC response
- `homepage_stats_mv` (created in `20260314100002_contracts_ranking.sql`) has no budget columns
- `get_homepage_stats()` RPC reads from this materialized view

## Proposed Solutions

### Option A: Update materialized view + RPC (Recommended)
- Add `budget_transfer_amount` and `budget_transfer_entity_count` to `homepage_stats_mv`
- Update `get_homepage_stats()` to return the new columns
- **Effort:** Small
- **Risk:** Low — just adding columns to an existing pattern

## Acceptance Criteria

- [ ] Homepage shows total including budget transfers
- [ ] `REFRESH MATERIALIZED VIEW CONCURRENTLY homepage_stats_mv` includes budget data
- [ ] Migration file created
