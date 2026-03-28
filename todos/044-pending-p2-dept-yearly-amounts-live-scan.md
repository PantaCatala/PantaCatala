---
status: pending
priority: p2
issue_id: "044"
tags: [code-review, performance, sql, materialized-view, department]
dependencies: []
---

# `get_dept_yearly_amounts` does a live 19.5M-row scan per department page render

## Problem Statement

`get_dept_yearly_amounts` joins the `grants` table (19.5M rows) live on every department detail page render. For popular departments (Educació, Salut) with hundreds of thousands of grants, this query takes several seconds per cold render — violating the project's sub-1s page load requirement.

`revalidate = 3600` means cold renders happen at most once per hour per dept, but with ~400 departments this is a frequent event.

## Findings

`supabase/migrations/20260327000003_dept_detail_rpcs.sql:132-148`:
```sql
SELECT g.grant_year AS year, SUM(g.amount) AS total_amount
FROM public.grants g
JOIN public.dept_grants_mv d ON d.dept_slug = p_slug
WHERE g.department = d.department
  AND g.superseded IS NOT TRUE
  AND g.is_credit IS NOT TRUE
  AND g.grant_year BETWEEN 2016 AND EXTRACT(YEAR FROM NOW())::INT
GROUP BY g.grant_year
```

The `002b` index `(department, grant_year DESC, id) WHERE superseded IS NOT TRUE` helps but doesn't cover the `is_credit` condition. Also `002b` is applied manually and may not be in place.

Source: performance-oracle, migration-reviewer.

## Proposed Solution

**Option A — Materialize yearly totals per dept** (recommended)

Add a `dept_yearly_grants_mv` matview:
```sql
CREATE MATERIALIZED VIEW public.dept_yearly_grants_mv AS
SELECT
  public.slugify_department(g.department) AS dept_slug,
  g.grant_year AS year,
  SUM(g.amount) AS total_amount
FROM public.grants g
WHERE g.superseded IS NOT TRUE AND g.is_credit IS NOT TRUE
  AND g.department IS NOT NULL AND g.grant_year IS NOT NULL
GROUP BY 1, 2;

CREATE UNIQUE INDEX ON public.dept_yearly_grants_mv (dept_slug, year);
```

Then redirect `get_dept_yearly_amounts` to read from it — O(1) lookup, sub-5ms.

Refresh alongside `dept_grants_mv` after each resync.

**Option B — Add composite index covering all filter columns**
```sql
CREATE INDEX CONCURRENTLY idx_grants_dept_year_credit
ON public.grants (department, grant_year DESC)
WHERE superseded IS NOT TRUE AND is_credit IS NOT TRUE;
```
Reduces scan but doesn't eliminate it. Less effective for large departments.

## Acceptance Criteria

- [ ] `/subvencions/departament/[slug]` page loads in <500ms for largest departments
- [ ] Yearly breakdown chart data loads correctly

## Work Log

- 2026-03-28: Identified by performance-oracle and migration-reviewer on MR !43
