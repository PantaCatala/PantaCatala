---
status: pending
priority: p3
issue_id: "048"
tags: [code-review, dead-code, yagni, simplicity]
dependencies: []
---

# `govern-party-mapping.ts` is dead code in this branch — should not ship

## Problem Statement

`src/lib/political/govern-party-mapping.ts` (88 lines) exports `GOVERN_DEPARTMENT_PARTY` and `getPartyFromDepartment`. No page, component, or API route in `src/` imports it — only `scripts/scrape-wikipedia-governs.ts` does. This is YAGNI: speculative infrastructure for future dept-to-party mapping that adds noise and a legally risky fallback (`getPartyFromDepartment` defaults any string containing "DEPARTAMENT" to "PSC").

## Findings

- `src/lib/political/govern-party-mapping.ts:88` — exported but no `src/` importer
- `getPartyFromDepartment` fallback regex: `/DEPARTAMENT|DIRECCIO\s+GENERAL|SECRETARI/i` → returns `'PSC'` for any match, regardless of historical government or autonomous agency
- This will misclassify non-current-government data (historical records, other autonomous communities)

Source: code-simplicity-reviewer (P2-5), kieran-typescript-reviewer (#10).

## Proposed Solution

Remove `src/lib/political/govern-party-mapping.ts` from this MR's commit. It can be added when there is an actual consumer. The scrape script can import from its own local definition.

## Acceptance Criteria

- [ ] File removed or moved outside `src/`
- [ ] No import errors after removal
- [ ] Build passes

## Work Log

- 2026-03-28: Identified by simplicity-reviewer and typescript-reviewer on MR !43
