---
status: pending
priority: p2
issue_id: "017"
tags: [code-review, security, telegram-gate, edge-runtime, performance]
dependencies: []
---

# Fix btoa byte loop + hoist importKey to module scope

## Problem Statement

Two related implementation issues in `telegram-auth.ts`:

### Issue 1: btoa spread overflow
Using `btoa(String.fromCharCode(...new Uint8Array(buf)))` with the spread operator (`...`) on a `Uint8Array` will throw a "Maximum call stack size exceeded" RangeError on large arrays. The spread operator expands all bytes as arguments to `String.fromCharCode`, which overflows the JS call stack for typical HMAC output sizes (32 bytes). While 32 bytes won't overflow, the same pattern is dangerous for larger buffers (e.g. when building the data_check_string for many Telegram params) and is a latent bug.

The safe pattern is a byte-by-byte loop:
```typescript
// UNSAFE (spreads all bytes as arguments — stack overflow risk for large buffers)
btoa(String.fromCharCode(...new Uint8Array(buf)))

// SAFE
const bytes = new Uint8Array(buf);
let binary = '';
for (let i = 0; i < bytes.length; i++) {
  binary += String.fromCharCode(bytes[i]);
}
btoa(binary);
```

### Issue 2: importKey on every verification call
`crypto.subtle.importKey` is called inside the `verifyTelegramHash` function body, meaning it runs on every incoming request. Key import is relatively expensive (involves key material validation). Since the secret key is derived from `TELEGRAM_BOT_TOKEN` which is a module-level constant, the import can be hoisted to module scope and reused.

## Proposed Solution

In `src/lib/telegram-auth.ts`:

```typescript
// Module-level: derive secret key once at startup
const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN!;
const enc = new TextEncoder();

// Lazy-initialized promise — resolves once, reused on all subsequent calls
let _hmacKeyPromise: Promise<CryptoKey> | null = null;

async function getHmacKey(): Promise<CryptoKey> {
  if (!_hmacKeyPromise) {
    _hmacKeyPromise = (async () => {
      const secretKeyBytes = await crypto.subtle.digest('SHA-256', enc.encode(BOT_TOKEN));
      return crypto.subtle.importKey('raw', secretKeyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
    })();
  }
  return _hmacKeyPromise;
}

export async function verifyTelegramHash(params: Record<string, string>): Promise<boolean> {
  const { hash, ...rest } = params;
  if (!hash) return false;

  const dataCheckString = Object.keys(rest)
    .sort()
    .map(k => `${k}=${rest[k]}`)
    .join('\n');

  const hmacKey = await getHmacKey();

  // Parse hex hash into bytes — safe byte-by-byte
  const hashBytes = new Uint8Array(hash.match(/../g)!.map(h => parseInt(h, 16)));

  return crypto.subtle.verify('HMAC', hmacKey, hashBytes, enc.encode(dataCheckString));
}
```

**Note:** The lazy promise pattern is safe for Edge Runtime — it initializes once per cold start and is shared across requests in the same isolate.

## Technical Details

**Affected files:**
- `src/lib/telegram-auth.ts` — fix btoa byte loop, hoist importKey

**Why lazy promise instead of top-level await?**
Top-level `await` at module scope in Edge Runtime can cause issues with Next.js module evaluation order. The lazy promise pattern is safer and equivalent in practice.

## Acceptance Criteria

- [ ] No `btoa(String.fromCharCode(...new Uint8Array(buf)))` patterns remain in telegram-auth.ts
- [ ] `crypto.subtle.importKey` is called at most once per Edge Runtime isolate lifecycle
- [ ] `verifyTelegramHash` still returns correct results for valid and invalid hashes

## Work Log

### 2026-03-27 - Code Review Discovery

**By:** TypeScript Reviewer, Performance Oracle
