---
status: pending
priority: p3
issue_id: "036"
tags: [code-review, performance, explorer, ux]
dependencies: []
---

# `/explorer` page loads blank then fetches — add server-side first-page prefetch

## Problem Statement
The `/explorer` RSC fetches filter options server-side (cached) but does NOT prefetch the first page of results. `ExplorerClient` renders blank and fires an RPC on mount. This causes a visible blank→data flash on every load.

## Proposed Solution
In `src/app/explorer/page.tsx`, fetch the first page server-side alongside the filter options (for the no-filter default case). Pass as `initialGrants`/`initialContracts` props. ExplorerClient skips the mount fetch if pre-loaded data is provided.

The `revalidate = 300` means the first page of unfiltered results is served from cache for 5 minutes — effectively free for common landings.

## Acceptance Criteria
- [ ] `/explorer` renders with first 50 rows visible without client-side loading flash (no-filter case)
- [ ] Filtered navigations (via `?department=...`) still load server-side
- [ ] Does not regress TTI

## Work Log
- 2026-03-28: P3 performance improvement identified in ce:review.
