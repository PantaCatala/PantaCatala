---
status: pending
priority: p2
issue_id: "034"
tags: [code-review, security, gdpr, rls, database]
dependencies: []
---

# Entities RLS policy allows `anon` to read anonymized entity records

## Problem Statement
The `entities` table has `USING (true)` for the anon SELECT policy, meaning ALL entities including `is_anonymized = true` records are readable directly via PostgREST. The new `dept_entity_grants_mv` matview (with `GRANT SELECT TO anon`) exposes `entity_id` values including anonymized entities. An attacker can combine the two to retrieve name/CIF for anonymized entities.

**Attack path:**
1. `GET /rest/v1/dept_entity_grants_mv?dept_slug=eq.X` → returns entity_ids (including anonymized)
2. `GET /rest/v1/entities?id=eq.<uuid>` → returns name, cif (no RLS filter on anonymization)

The RPCs (`search_grants_records`, etc.) correctly filter `is_anonymized IS NOT TRUE`, but direct PostgREST table access bypasses this.

## Findings
- Pre-existing gap in `supabase/migrations/20260310000000_initial_schema.sql` — the entities RLS `USING (true)` predicate
- Worsened by new `GRANT SELECT ON public.dept_entity_grants_mv TO anon` in `20260327000003_dept_detail_rpcs.sql`
- Security sentinel finding from ce:review 2026-03-28

## Proposed Solutions

### Option A: Tighten entities RLS (recommended)
```sql
DROP POLICY IF EXISTS "Public read entities" ON entities;
CREATE POLICY "Public read entities" ON entities
  FOR SELECT TO anon
  USING (is_anonymized IS NOT TRUE);
```
**Risk**: Existing pages that query entities directly (if any) would need to be checked. RPCs are unaffected since they are SECURITY DEFINER.

### Option B: Revoke direct PostgREST access to new matviews
Revoke `SELECT ON dept_entity_grants_mv TO anon` and ensure all access goes through RPCs which have the `is_anonymized` filter.

### Option C: Combined (belt and suspenders)
Both A and B — RLS on entities table + rely on RPCs for matview access.

## Acceptance Criteria
- [ ] `GET /rest/v1/entities?is_anonymized=is.true` returns 0 rows for anon role
- [ ] Entity detail pages still load for non-anonymized entities
- [ ] RPCs unaffected (they run as SECURITY DEFINER)
- [ ] Dry-run on local DB before production

## Work Log
- 2026-03-28: Found during ce:review. Pre-existing but worsened by new matview GRANTs.
