---
status: pending
priority: p1
issue_id: "028"
tags: [code-review, security, telegram-gate, open-redirect]
dependencies: []
---

# Fix safeRedirect to handle backslash bypass and encoded characters

## Problem Statement

The `safeRedirect()` function in the plan checks:
1. `startsWith('/')` — rejects relative URLs
2. `!startsWith('//')` — rejects protocol-relative URLs
3. `!includes(':')` — rejects `javascript:` and `data:`

This is insufficient. Three bypass vectors remain:

### Bypass 1: Backslash normalization
```
\/evil.com → some browsers normalize to //evil.com
```
The check `startsWith('/')` passes for `\/evil.com` (starts with `/`). Some browsers and redirect handlers normalize `\/` to `//`, leading to navigation to `evil.com`.

### Bypass 2: Encoded protocol separator
```
/auth/login?redirect=https%3A%2F%2Fevil.com
```
`%3A` is `:` encoded. The `includes(':')` check is applied to the **encoded** string, so it passes. After the redirect, the browser decodes it and navigates to `https://evil.com`.

### Bypass 3: Encoded double-slash
```
redirect=%2F%2Fevil.com
```
`%2F%2F` decodes to `//`. The `startsWith('//')` check is applied to the encoded string, which starts with `%`, not `/`.

## Proposed Solution

Decode the URL before any checks, then use a strict allowlist regex:

```typescript
export function safeRedirect(redirect: string | null | undefined): string {
  if (!redirect) return '/';

  // Decode before checking — prevents encoded bypass
  let decoded: string;
  try {
    decoded = decodeURIComponent(redirect);
  } catch {
    return '/';
  }

  // Must start with / followed by a non-slash, non-backslash character
  // OR be exactly "/"
  // Regex: starts with /, second char is not / or \, or string is exactly /
  if (decoded === '/') return '/';
  if (!/^\/[^\/\\]/.test(decoded)) return '/';

  // Must not contain protocol separator anywhere
  if (decoded.includes('://') || decoded.includes(':')) return '/';

  return decoded;
}
```

**Why `decodeURIComponent` first?**
All redirect param values come from `searchParams.get('redirect')` which returns the already-decoded value in most URL APIs — but double-encoding (`%252F`) can slip through. Using `decodeURIComponent` once with a try/catch is safe.

**Why `/^\/[^\/\\]/` regex?**
Rejects: `//evil.com`, `/\evil.com`, `/\\/evil.com`
Accepts: `/subvencions`, `/entitats?cerca=test`, `/?lang=ca`

## Technical Details

**Affected files:**
- `src/lib/telegram-auth.ts` — `safeRedirect()` function

## Acceptance Criteria

- [ ] `safeRedirect('//evil.com')` returns `'/'`
- [ ] `safeRedirect('\/evil.com')` returns `'/'`
- [ ] `safeRedirect('%2F%2Fevil.com')` returns `'/'`
- [ ] `safeRedirect('https%3A%2F%2Fevil.com')` returns `'/'`
- [ ] `safeRedirect('/subvencions?cerca=test')` returns `'/subvencions?cerca=test'`
- [ ] `safeRedirect('/')` returns `'/'`
- [ ] `safeRedirect(null)` returns `'/'`

## Work Log

### 2026-03-27 - Code Review Discovery

**By:** Security Sentinel (HIGH)
