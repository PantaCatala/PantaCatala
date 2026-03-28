---
status: complete
priority: p2
issue_id: "033"
tags: [code-review, explorer, export, agent-native]
dependencies: []
---

# Export routes `/api/export/grants` and `/api/export/contracts` not implemented

## Problem Statement
`ExplorerClient` shows CSV and JSON export buttons that link to `/api/export/grants?format=csv|json` and `/api/export/contracts?format=csv|json`. These routes do not exist — clicking them returns a Next.js 404. The export buttons are the primary machine-readable exit point from the explorer for both users and LLM agents.

The migration comment at line 65 of `20260327000002_explorer_matviews_rpcs.sql` says "Export uses separate uncapped function" — but that function was also never created.

## Findings
- `src/components/explorer/ExplorerClient.tsx:463-474` — export links rendered with no disabled state
- No `src/app/api/export/grants/route.ts` or `src/app/api/export/contracts/route.ts` exists
- The existing `/api/export/route.ts` handles entity-level export only
- Export links also silently drop `min_amount` and `max_amount` from the URL

## Proposed Solutions

### Option A: Implement export routes (recommended)
Create `src/app/api/export/grants/route.ts` and `src/app/api/export/contracts/route.ts`. Each route:
- Accepts the same filter params as the explorer page
- Calls `search_grants_records`/`search_contracts_records` with a higher `p_limit` (or loops with cursor pagination)
- Returns CSV or JSON depending on `?format=`
- Rate-limited by existing middleware

Also create uncapped RPC variants (`export_grants_records`, `export_contracts_records`) that remove the 100-row cap.

### Option B: Disable buttons until routes exist
Add `disabled` state + tooltip "Pròximament" to the export buttons. Prevents user confusion.

## Acceptance Criteria
- [ ] CSV download returns UTF-8 CSV with headers
- [ ] JSON download returns array of records
- [ ] All active filters (including min/max amount) are reflected in the export
- [ ] Rate limited (existing middleware covers `/api/export/` sub-paths)
- [ ] Export buttons disabled or hidden if routes don't exist yet

## Work Log
- 2026-03-28: Found during ce:review. All other P1 issues fixed. This is P2 — buttons exist but 404.
