---
status: pending
priority: p2
issue_id: "046"
tags: [code-review, performance, export, rpc]
dependencies: []
---

# Export routes paginate via 50 serial RPC calls for a 5,000-row export

## Problem Statement

`/api/export/grants` and `/api/export/contracts` use `BATCH_SIZE = 100` with `MAX_ROWS = 5_000`, requiring up to 50 sequential RPC round-trips. Each round-trip from Vercel to Supabase is 20-80ms. A full 5,000-row export takes 1-4 seconds of serial network time — not counting DB execution.

The underlying RPCs cap `p_limit` at `LEAST(p_limit, 100)`, so increasing `BATCH_SIZE` alone won't help.

## Findings

`src/app/api/export/grants/route.ts:88`:
```ts
const BATCH_SIZE = 100;
const MAX_ROWS = 5_000;
// → up to 50 sequential awaits
```

RPC migration: `search_grants_records` enforces `LEAST(p_limit, 100)` server-side.

Source: performance-oracle (#6).

## Proposed Solution

**Option A — Raise the RPC cap for server-side export paths** (recommended)

Add an `export_grants_records` RPC (or a parameter `p_server_side BOOLEAN DEFAULT FALSE`) that allows up to 1,000 rows per batch, reducing round-trips to 5 for a full export.

**Option B — Increase BATCH_SIZE + relax RPC cap conditionally**

Pass a secret header `X-Export-Server: true` verified in the RPC or middleware to unlock higher limits. Complex but avoids a separate RPC.

**Option C — Single-query export**

For server-side use, run a single `search_grants_records` with `p_limit = 5000` by removing the client-safety cap. No pagination needed. Only viable if the export is server-to-server (no timeout risk).

## Acceptance Criteria

- [ ] 5,000-row CSV export completes in <2s end-to-end
- [ ] Export quality/correctness unchanged

## Work Log

- 2026-03-28: Identified by performance-oracle reviewing MR !43
