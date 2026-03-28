---
status: pending
priority: p3
issue_id: "023"
tags: [code-review, simplicity, telegram-gate, yagni]
dependencies: []
---

# Remove src/app/auth/login/layout.tsx (YAGNI)

## Problem Statement

The plan includes `src/app/auth/login/layout.tsx` as a dedicated layout for the auth section. The Simplicity Reviewer flagged this as a YAGNI violation: there is only one auth page (`/auth/login`), and a layout adds complexity without providing value. A single page doesn't need a layout wrapper — the root layout already provides the HTML shell.

## Proposed Solution

Do not create `src/app/auth/login/layout.tsx`. The login page should use the root layout (`src/app/layout.tsx`) directly, which already wraps all pages.

If the login page needs to suppress navigation or change the visual appearance, do it inside `src/app/auth/login/page.tsx` itself (e.g., conditional rendering based on pathname).

## Technical Details

**Affected files:**
- `src/app/auth/login/layout.tsx` — do not create this file
- `docs/plans/2026-03-27-feat-telegram-preview-gate-plan.md` — note: layout was included in the plan but should be omitted

## Acceptance Criteria

- [ ] `src/app/auth/login/layout.tsx` does not exist
- [ ] Login page renders correctly using the root layout
- [ ] If the login page needs a minimal/stripped layout, it handles that internally

## Work Log

### 2026-03-27 - Code Review Discovery

**By:** Code Simplicity Reviewer
