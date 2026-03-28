---
status: pending
priority: p2
issue_id: "021"
tags: [code-review, telegram-gate, open-redirect, ux]
dependencies: []
---

# Encode full path+search (not just pathname) in redirect param

## Problem Statement

The middleware currently saves only `pathname` in the `redirect` query parameter when redirecting unauthenticated requests to the login page:

```typescript
loginUrl.searchParams.set('redirect', pathname);
```

This loses the query string. If a user visits:
`preview.menjometre.cat/entitats?cerca=ajuntament&any=2024`

They get redirected to login, then after successful login they land on:
`preview.menjometre.cat/entitats` — the search query is gone.

For links shared in issues/Slack/email that include query params, this is a silent data loss.

## Proposed Solution

Use `pathname + search` instead of just `pathname`:

```typescript
// In middleware.ts — preview gate redirect
const redirectPath = request.nextUrl.pathname + request.nextUrl.search;
const loginUrl = new URL('/auth/login', request.url);
loginUrl.searchParams.set('redirect', redirectPath);
return NextResponse.redirect(loginUrl);
```

The `safeRedirect()` function must still validate the combined path:

```typescript
export function safeRedirect(redirect: string | null): string {
  if (!redirect) return '/';
  // Must start with / but not // (protocol-relative)
  if (!redirect.startsWith('/') || redirect.startsWith('//')) return '/';
  // Must not contain protocol separator
  if (redirect.includes('://')) return '/';
  return redirect;
}
```

The validation still works because `pathname + search` always starts with `/` and never contains `://`.

## Technical Details

**Affected files:**
- `src/middleware.ts` — change `pathname` to `pathname + search` in redirect param
- `src/lib/telegram-auth.ts` — verify `safeRedirect()` handles query strings correctly (it does — `?` and `&` are valid path characters)

## Acceptance Criteria

- [ ] Visiting `/entitats?cerca=ajuntament` while unauthenticated redirects to login
- [ ] After login, user is returned to `/entitats?cerca=ajuntament` (query string preserved)
- [ ] `safeRedirect()` still rejects `//evil.com`, `https://evil.com`, and empty strings
- [ ] Plain `/` redirect still works

## Work Log

### 2026-03-27 - Code Review Discovery

**By:** TypeScript Reviewer
