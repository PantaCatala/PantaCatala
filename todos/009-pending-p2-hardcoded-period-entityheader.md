---
status: pending
priority: p2
issue_id: "009"
tags: [code-review, quality]
dependencies: []
---

# Hardcoded period "2014-2025" in EntityHeader budget stats

## Problem Statement

Budget-dominated entities show `"2014\u20132025"` as a hardcoded string. Non-budget entities compute period dynamically from year fields. Budget entities should also derive from actual data.

**Flagged by:** TypeScript reviewer

## Proposed Solutions

Compute from entity fields or pass budget year range from the entity page.

- **Effort:** Small
- **Risk:** None
