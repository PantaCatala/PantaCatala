---
status: pending
priority: p1
issue_id: "027"
tags: [code-review, security, telegram-gate, vercel, deployment]
dependencies: []
---

# Gate also applies to Vercel auto-generated preview URLs (*.vercel.app)

## Problem Statement

The middleware gate checks `host === 'preview.menjometre.cat'`. Every Vercel deployment also auto-generates URLs like `menjometre-abc123-segellfoscia.vercel.app`. These URLs serve the exact same build but are NOT gated — anyone who discovers the Vercel-generated URL can access the preview without Telegram authentication.

For a gate whose purpose is to protect unreleased features, this is a complete bypass. Vercel-generated URLs are not random — they follow a predictable pattern from the repo name and deployment ID, and are logged in Vercel's deployment dashboard which may be visible to collaborators.

## Findings

- Security Sentinel: "HIGH — Vercel auto-generated URLs bypass the gate entirely. Every deployment creates multiple URLs serving the same content ungated."
- Agent-Native Reviewer confirmed: gate is host-name-only, misses all Vercel-assigned URLs

## Proposed Solutions

### Option 1: Return 403 for non-canonical hostnames (Recommended)

In middleware, within the preview gate context, add a check that blocks non-canonical hostnames outright (not redirects to login — a redirect would forward users to the canonical URL which would then pass the gate):

```typescript
// In middleware.ts
const host = request.headers.get('host') ?? '';
const isPreviewCanonical = host === 'preview.menjometre.cat';
const isVercelPreview = host.endsWith('.vercel.app') && host !== 'menjometre.vercel.app';

if (isVercelPreview) {
  // Block non-canonical preview URLs entirely — return 403, not redirect
  return new NextResponse('Access via preview.menjometre.cat only', { status: 403 });
}
```

**Pros:** Vercel URLs serve no traffic. Direct, no redirect loop.
**Cons:** Returns a plain text 403, which is slightly unfriendly.
**Effort:** 15 min
**Risk:** Low

---

### Option 2: Vercel Platform Password Protection

Enable Vercel's built-in "Password Protection" for preview deployments in the Vercel dashboard (Settings → Security → Password Protection). This gates ALL Vercel-generated URLs at the platform level, independent of Next.js middleware.

**Pros:** Platform-level, no code changes. Catches even static assets.
**Cons:** Requires a Vercel Pro/Enterprise plan. Password is a shared secret (not per-user like Telegram).
**Effort:** 5 min (if on Pro plan)
**Risk:** Low

---

### Option 3: Use `VERCEL_ENV` to detect preview + block non-matching hostname

```typescript
const isPreviewEnv = process.env.VERCEL_ENV === 'preview';
const isCanonicalHost = host === 'preview.menjometre.cat';

if (isPreviewEnv && !isCanonicalHost) {
  return new NextResponse('Use canonical preview URL', { status: 403 });
}
```

**Note:** `VERCEL_ENV` is available as a system env var in all Vercel deployments (no configuration needed). This also handles local dev gracefully (`VERCEL_ENV` is undefined locally → condition doesn't apply).

**Effort:** 15 min
**Risk:** Low

## Acceptance Criteria

- [ ] Visiting `https://menjometre-abc123.vercel.app` returns 403 (not 200 or redirect)
- [ ] Visiting `https://preview.menjometre.cat` still shows the Telegram gate
- [ ] Production (`menjometre.cat`) is unaffected
- [ ] Local dev (`localhost:3000`) is unaffected

## Work Log

### 2026-03-27 - Code Review Discovery

**By:** Security Sentinel (HIGH), Agent-Native Reviewer
