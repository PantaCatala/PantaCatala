---
status: pending
priority: p2
issue_id: "004"
tags: [code-review, quality]
dependencies: []
---

# `IRPF_DECLARANTS` constant duplicated 3 times

## Problem Statement

The magic number `4_050_000` appears in:
- `src/app/pressupostos/page.tsx` (line 12)
- `src/components/entity/EntityHeader.tsx` (line 17)
- `src/app/entitat/[identifier]/page.tsx` (line 897, inline)

When AEAT publishes new data, all three must be updated.

**Flagged by:** Simplicity reviewer, TypeScript reviewer

## Proposed Solutions

Extract to `src/lib/constants.ts`:
```typescript
export const IRPF_DECLARANTS = 4_050_000;
```

Also extract `fmtEuros` (duplicate of `formatEuros`) and `fmtPerCapita`/`fmtPerContribuent` to shared utils.

- **Effort:** Small
- **Risk:** None

## Acceptance Criteria

- [ ] Single source of truth for IRPF_DECLARANTS
- [ ] No duplicate formatting functions
