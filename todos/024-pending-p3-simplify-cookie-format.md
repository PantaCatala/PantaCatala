---
status: pending
priority: p3
issue_id: "024"
tags: [code-review, simplicity, telegram-gate, cookies]
dependencies: []
---

# Simplify cookie format from base64url JSON to plain text

## Problem Statement

The plan uses `base64url(JSON payload) + '.' + base64url(HMAC-SHA256 sig)` as the session cookie format. This is a micro-JWT. The Simplicity Reviewer noted this is more complex than necessary for the use case: the session only carries `uid` (Telegram user ID) and `exp` (expiry timestamp). A flat text format is simpler to implement and debug.

## Proposed Solution

Use `{userId}:{expiry}:{hex(HMAC)}` — plain text, colon-separated, no base64url encoding of the payload:

```typescript
// Sign
const payload = `${userId}:${expiry}`;
const sig = await hmacSign(payload, sessionSecret);
const token = `${payload}:${sig}`; // e.g. "123456789:1711580400:a3f2b1..."

// Verify
export async function verifySessionCookie(token: string): Promise<{ uid: number; exp: number } | null> {
  const parts = token.split(':');
  if (parts.length !== 3) return null;
  const [userId, expiry, sig] = parts;

  // Check expiry first (cheap)
  if (Date.now() / 1000 > parseInt(expiry)) return null;

  // Verify HMAC
  const payload = `${userId}:${expiry}`;
  const expected = await hmacSign(payload, process.env.PREVIEW_SESSION_SECRET!);
  if (expected !== sig) return null;

  return { uid: parseInt(userId), exp: parseInt(expiry) };
}
```

**Pros:** No base64url encoding/decoding. Cookie value is human-readable in DevTools. Simpler to debug. Same security properties (HMAC-SHA256 prevents forgery; expiry is in the signed payload).
**Cons:** Slightly longer cookie value (hex HMAC is 64 chars). Still trivial.
**Effort:** 15 min (simplification)
**Risk:** Low

## Technical Details

**Affected files:**
- `src/lib/telegram-auth.ts` — `signSessionCookie()` and `verifySessionCookie()`

## Acceptance Criteria

- [ ] Cookie format is `{userId}:{expiry}:{hex(HMAC-SHA256)}`
- [ ] `verifySessionCookie()` correctly rejects expired tokens
- [ ] `verifySessionCookie()` correctly rejects forged tokens (wrong HMAC)
- [ ] No base64url encoding in the session cookie implementation

## Work Log

### 2026-03-27 - Code Review Discovery

**By:** Code Simplicity Reviewer
