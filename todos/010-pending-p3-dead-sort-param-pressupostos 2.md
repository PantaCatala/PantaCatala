---
status: pending
priority: p3
issue_id: "010"
tags: [code-review, quality]
dependencies: []
---

# Dead `sort` param in pressupostos page

## Problem Statement

The `sort` search param is parsed, preserved in URLs, but never used to change ordering. YAGNI violation.

**Flagged by:** Simplicity reviewer

## Proposed Solutions

Remove `sort` from interface, variable, and `baseParams`. Add back when implementing sort.

- **Effort:** Small
- **Risk:** None
