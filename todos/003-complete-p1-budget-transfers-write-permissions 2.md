---
status: complete
priority: p1
issue_id: "003"
tags: [code-review, security]
dependencies: []
---

# `budget_transfers` table has write permissions for anon/authenticated

## Problem Statement

The migration grants only SELECT to anon/authenticated, but runtime verification shows INSERT/UPDATE/DELETE are also granted (likely from schema-level defaults). While RLS has only SELECT policies, write permissions could be exploited if RLS is ever disabled.

**Flagged by:** Security sentinel

## Proposed Solutions

### Option A: Explicitly revoke write permissions (Recommended)
```sql
REVOKE INSERT, UPDATE, DELETE ON budget_transfers FROM anon, authenticated;
```
- **Effort:** Small (1 line in migration)
- **Risk:** None

## Acceptance Criteria

- [ ] `anon` and `authenticated` cannot INSERT/UPDATE/DELETE on `budget_transfers`
- [ ] SELECT still works for both roles
