---
status: pending
priority: p2
issue_id: "042"
tags: [code-review, security, xss, contracts, href]
dependencies: []
---

# `publication_url` from DB rendered unvalidated in anchor `href` — stored XSS risk

## Problem Statement

`ContractsSection.tsx` renders `c.publication_url` directly in an `<a href>` without validating the URL protocol. If a contract record contains `javascript:` or `data:text/html` in `publication_url`, a browser will execute it on click. Same risk applies to `regulatory_url_ca` in `GrantsSection.tsx`.

Source data is official open data so probability is low, but this is a defence-in-depth gap.

## Findings

`src/components/entity/ContractsSection.tsx:1133-1143`:
```tsx
href={c.publication_url || `https://contractaciopublica.cat/...`}
```

`src/components/entity/GrantsSection.tsx` — `getExternalUrl(g)` wrapper around `regulatory_url_ca`.

`target="_blank" rel="noopener noreferrer"` mitigates tab-napping but NOT `javascript:` execution.

Source: security-sentinel (P2-3).

## Proposed Solution

Add a URL safety check before rendering:
```ts
function isSafeUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch { return false; }
}
```

Usage:
```tsx
href={isSafeUrl(c.publication_url) ? c.publication_url! : `https://contractaciopublica.cat/...`}
```

Apply to both `ContractsSection.tsx` and `GrantsSection.tsx`.

## Acceptance Criteria

- [ ] `javascript:alert(1)` in `publication_url` falls back to the default URL
- [ ] Valid `https://` URLs render as-is
- [ ] `isSafeUrl` helper is shared (not duplicated in both components)

## Work Log

- 2026-03-28: Identified by security-sentinel reviewing MR !43
