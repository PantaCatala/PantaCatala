---
status: pending
priority: p2
issue_id: "007"
tags: [code-review, security]
dependencies: ["001"]
---

# ILIKE wildcards not escaped in `get_entity_directius`

## Problem Statement

The `get_entity_directius` function does `ILIKE '%' || clean_name || '%'` without escaping `%` or `_` metacharacters in the input. Passing `p_entity_name = '%'` returns ALL directius records.

**Flagged by:** Security sentinel

## Proposed Solutions

Add to the plpgsql function:
```sql
clean_name := replace(replace(replace(clean_name, '\', '\\'), '%', '\%'), '_', '\_');
```

- **Effort:** Small (include in migration from todo 001)
- **Risk:** None
