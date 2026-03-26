---
status: pending
priority: p3
issue_id: "011"
tags: [code-review, performance]
dependencies: []
---

# Parallelize pressupostos page RPC calls

## Problem Statement

Two independent RPC calls run sequentially. When `year` is provided (all navigation after first visit), both can run in parallel, saving ~11ms per page load.

**Flagged by:** Performance oracle

## Proposed Solutions

Use `Promise.all` when `year` param is present. Default to current year when not.

- **Effort:** Small
- **Risk:** Low
