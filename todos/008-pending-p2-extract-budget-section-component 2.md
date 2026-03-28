---
status: pending
priority: p2
issue_id: "008"
tags: [code-review, architecture]
dependencies: []
---

# Extract budget transfers section and directius table to components

## Problem Statement

~100 lines of IIFE inside entity page JSX for budget transfers section, plus ~30 lines inline for directius table. Entity page is already very large.

**Flagged by:** Simplicity reviewer, TypeScript reviewer

## Proposed Solutions

1. Extract `<BudgetTransfersSection budgetTransfers={rows} />` component
2. Extract `<DirectiusPublics directius={data} />` component
3. Pass `isBudgetDominated` as prop to EntityHeader instead of duplicating the check

- **Effort:** Medium
- **Risk:** Low
