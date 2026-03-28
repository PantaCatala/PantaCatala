---
status: complete
priority: p1
issue_id: "001"
tags: [code-review, database, deployment]
dependencies: []
---

# Missing migration for `get_entity_directius` RPC

## Problem Statement

The `get_entity_directius` RPC function was created manually on the local database but has no corresponding migration file. This means:
- The function will NOT exist on production after migration replay
- Entity pages will error on the `Promise.all` (17 parallel queries, one fails)
- No version control or audit trail for the function definition

**Flagged by:** TypeScript reviewer, Security sentinel, Performance oracle, Agent-native reviewer (all 4 agents)

## Findings

- Entity page calls `supabase.rpc("get_entity_directius", { p_entity_name: entity.name })` at `src/app/entitat/[identifier]/page.tsx:331`
- Function exists in local DB as plpgsql with comma-stripping logic for entity name matching
- No file in `supabase/migrations/` defines this function
- The ILIKE matching on `department` field is fragile (entity name substring match)

## Proposed Solutions

### Option A: Create migration with current ILIKE approach (Recommended short-term)
- Create `supabase/migrations/20260324200000_entity_directius_rpc.sql`
- Include the plpgsql function with comma-stripping and ILIKE metacharacter escaping
- **Pros:** Fast, matches current working behavior
- **Cons:** ILIKE is unindexable with leading wildcard, fragile name matching
- **Effort:** Small
- **Risk:** Low

### Option B: Add entity_id to politician_positions and join by ID
- Store `entity_id` on politician_positions during sync
- Replace ILIKE with FK join
- **Pros:** Correct, indexable, no false positives
- **Cons:** Requires sync script changes + backfill
- **Effort:** Medium
- **Risk:** Low

## Technical Details

- **Affected files:** `supabase/migrations/` (new file), `scripts/sync-soda-directius-publics.ts` (Option B)
- **Database changes:** New RPC function definition

## Acceptance Criteria

- [ ] Migration file exists in `supabase/migrations/`
- [ ] `npm run build` passes
- [ ] CCMA entity page shows 9 directius with salaries
- [ ] Fresh DB setup (`supabase migration up`) includes the function
