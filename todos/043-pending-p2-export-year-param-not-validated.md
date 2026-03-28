---
status: pending
priority: p2
issue_id: "043"
tags: [code-review, security, export, input-validation]
dependencies: []
---

# `year` parameter not validated in `/api/export/contracts` and `/api/export/grants`

## Problem Statement

`parseInt("abc")` returns `NaN`, which is passed to the RPC as `p_year`. The DB rejects it silently, producing an empty export with no user feedback. The entity export route at `route.ts:40-42` already has the correct guard — the global export routes don't.

## Findings

`src/app/api/export/contracts/route.ts:111`:
```ts
const year = sp.get("year") ? parseInt(sp.get("year")!) : null;
// No NaN/range check
```

Same in `src/app/api/export/grants/route.ts:205`.

Entity export has the correct pattern:
```ts
if (year !== null && (isNaN(year) || year < 1900 || year > 2100)) {
  return Response.json({ error: "Invalid year parameter" }, { status: 400 });
}
```

Source: security-sentinel (P2-5).

## Proposed Solution

Copy entity export validation to both global export routes:
```ts
const year = sp.get("year") ? parseInt(sp.get("year")!) : null;
if (year !== null && (isNaN(year) || year < 1900 || year > 2100)) {
  return Response.json({ error: "Invalid year parameter" }, { status: 400 });
}
```

## Acceptance Criteria

- [ ] `GET /api/export/grants?year=abc` returns 400 with a clear error message
- [ ] `GET /api/export/grants?year=2025` still works correctly

## Work Log

- 2026-03-28: Identified by security-sentinel reviewing MR !43
