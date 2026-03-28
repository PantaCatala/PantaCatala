---
status: pending
priority: p3
issue_id: "047"
tags: [code-review, typescript, slugify, maintainability]
dependencies: []
---

# Department slug generation duplicated inline in TypeScript vs SQL

## Problem Statement

`GrantsFilterBar.tsx` and `subvencions/departament/[slug]/page.tsx` both compute the department slug inline in JSX using a hardcoded regex chain. This must stay in sync with `slugify_department()` in Postgres. Any divergence produces dead links that are invisible at build time.

## Findings

`src/components/ranking/GrantsFilterBar.tsx:2419`:
```ts
href={`/subvencions/departament/${activeDepartment
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`}
```

Same pattern in `subvencions/departament/[slug]/page.tsx`.

SQL canonical version: `public.slugify_department()` in migration `20260327000003`.

Sources: performance-oracle (#10), kieran-typescript-reviewer (#4).

## Proposed Solution

1. Create `src/lib/slugify.ts`:
```ts
export function slugifyDepartment(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}
```

2. Replace inline slugify calls in both files with `import { slugifyDepartment }`.

Better long-term: expose `dept_slug` from `get_department_options()` RPC so the client uses the canonical DB-computed slug.

## Acceptance Criteria

- [ ] Single `slugifyDepartment` function in `src/lib/`
- [ ] No inline slug computation in JSX
- [ ] Department filter links work correctly

## Work Log

- 2026-03-28: Identified by performance-oracle and kieran-typescript-reviewer on MR !43
