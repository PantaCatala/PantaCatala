---
status: pending
priority: p2
issue_id: "006"
tags: [code-review, security, performance]
dependencies: []
---

# `p_limit` unbounded in `get_budget_top_entities` — DoS risk

## Problem Statement

The `p_limit` parameter accepts any integer. An attacker could call with `p_limit: 999999999` forcing PostgreSQL to return the entire aggregated dataset.

**Flagged by:** Security sentinel

## Proposed Solutions

Cap inside the function: `LIMIT LEAST(p_limit, 200) OFFSET p_offset`

- **Effort:** Small
- **Risk:** None

## Acceptance Criteria

- [ ] RPC caps at 200 rows regardless of input
