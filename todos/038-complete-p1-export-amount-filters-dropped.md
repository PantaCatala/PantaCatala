---
status: pending
priority: p1
issue_id: "038"
tags: [code-review, export, filters, data-correctness, explorer]
dependencies: []
---

# Export routes silently drop `min_amount`/`max_amount` filters

## Problem Statement

`/api/export/grants/route.ts` and `/api/export/contracts/route.ts` always pass `p_min_amount: null` and `p_max_amount: null` to the RPCs, even though the RPCs support these parameters and the Explorer UI correctly wires them. A user who sets an amount range in the Explorer and clicks CSV export receives **unfiltered data**.

The export link construction in `ExplorerClient.tsx` also omits `procedure` and `type` from the contracts export URL, compounding the issue.

## Findings

**Export routes** (`src/app/api/export/grants/route.ts:39-42`, `src/app/api/export/contracts/route.ts:40-43`):
```ts
// Both always pass null:
p_min_amount: null,
p_max_amount: null,
```

**ExplorerClient export links** (`ExplorerClient.tsx:2103-2113`):
- Manually-chained template literals omit `procedure`, `type`, `min_amount`, `max_amount`
- Built via string concatenation instead of `URLSearchParams`

Sources: agent-native-reviewer, kieran-typescript-reviewer, code-simplicity-reviewer.

## Proposed Solution

**Option A — Parse and forward amount params in export routes** (recommended)

In both export routes, add:
```ts
const minAmount = sp.get("min_amount") ? parseFloat(sp.get("min_amount")!) : null;
const maxAmount = sp.get("max_amount") ? parseFloat(sp.get("max_amount")!) : null;
// validate same as year:
if (minAmount !== null && (isNaN(minAmount) || minAmount < 0)) {
  return Response.json({ error: "Invalid min_amount" }, { status: 400 });
}
// pass to RPC:
p_min_amount: minAmount,
p_max_amount: maxAmount,
```

**Option B — Rebuild export URLs using URLSearchParams in ExplorerClient** (also needed)
```ts
function buildExportUrl(format: "csv" | "json"): string {
  const params = new URLSearchParams({ format });
  if (filters.q) params.set("q", filters.q);
  if (tab === "subvencions") {
    if (filters.department) params.set("department", filters.department);
    if (filters.finalitat) params.set("finalitat", filters.finalitat);
  } else {
    if (filters.organ) params.set("organ", filters.organ);
    if (filters.cpv) params.set("cpv", filters.cpv);
    if (filters.procedure) params.set("procedure", filters.procedure);
    if (filters.type) params.set("type", filters.type);
  }
  if (filters.year) params.set("year", filters.year);
  if (filters.min_amount) params.set("min_amount", filters.min_amount);
  if (filters.max_amount) params.set("max_amount", filters.max_amount);
  return `/api/export/${tab === "subvencions" ? "grants" : "contracts"}?${params}`;
}
```

Both options A and B are needed.

## Technical Details

- **Files**: `src/app/api/export/grants/route.ts`, `src/app/api/export/contracts/route.ts`, `src/components/explorer/ExplorerClient.tsx`

## Acceptance Criteria

- [ ] Setting min/max amount in Explorer and clicking CSV exports only filtered rows
- [ ] Procedure and type filters are included in contracts export URL
- [ ] Year param validated (reject NaN/out-of-range)

## Work Log

- 2026-03-28: Identified by multiple agents reviewing MR !43
