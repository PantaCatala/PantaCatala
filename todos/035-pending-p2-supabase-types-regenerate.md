---
status: pending
priority: p2
issue_id: "035"
tags: [code-review, typescript, supabase, types]
dependencies: []
---

# Regenerate Supabase TypeScript types after new migrations

## Problem Statement
`ExplorerClient.tsx` uses `(supabase as any).rpc("search_grants_records", ...)` and `(supabase as any).rpc("search_contracts_records", ...)` because the generated Supabase types don't include these new RPCs. The `as any` bypass + `as GrantRecord[]` assertion is a double unsafe cast that silently breaks if the RPC schema changes.

## Findings
- `src/components/explorer/ExplorerClient.tsx:126,159` — eslint-disable comments for explicit-any
- New RPCs in migration `20260327000002`: `search_grants_records`, `search_contracts_records`, `get_cpv_options`
- New RPCs in migration `20260327000003`: `get_dept_detail`, `get_dept_top_beneficiaris`, `get_dept_yearly_amounts`
- `src/app/subvencions/departament/[slug]/page.tsx` also uses inline type assertions for RPC results

## Proposed Solution
After migrations are applied to staging/production:

```bash
npx supabase gen types typescript --project-id <PROJECT_ID> > src/types/supabase.ts
```

Then update `ExplorerClient.tsx` to remove the `as any` cast and use properly typed RPC calls.

## Acceptance Criteria
- [ ] `src/types/supabase.ts` includes all 6 new RPCs
- [ ] No `as any` on supabase RPC calls in ExplorerClient
- [ ] `as GrantRecord[]` assertion replaced by typed result from generated types

## Work Log
- 2026-03-28: Identified during ce:review. Acceptable short-term but must not become permanent.
