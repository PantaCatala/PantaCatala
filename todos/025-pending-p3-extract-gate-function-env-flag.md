---
status: pending
priority: p3
issue_id: "025"
tags: [code-review, telegram-gate, middleware, maintainability]
dependencies: []
---

# Extract checkTelegramGate() function + TELEGRAM_GATE_ENABLED env var

## Problem Statement

The middleware gate logic will be inlined in `src/middleware.ts` alongside the existing rate limiting code. As the gate grows (bypass token check, env var guard, cookie verification), the middleware becomes harder to read and test. The Architecture Strategist recommends extracting the gate into its own function for clarity and testability.

Additionally, an `TELEGRAM_GATE_ENABLED` env var (default `true` for `preview.menjometre.cat`) makes it easy to temporarily disable the gate without a code deploy — useful during debugging or if the Telegram service is unavailable.

## Proposed Solution

In `src/middleware.ts`:

```typescript
import { checkTelegramGate } from '@/lib/telegram-gate';

export async function middleware(request: NextRequest) {
  const host = request.headers.get('host') ?? '';

  // Telegram gate — preview only
  if (host === 'preview.menjometre.cat') {
    const gateResponse = await checkTelegramGate(request);
    if (gateResponse) return gateResponse; // null = pass through
  }

  // Rate limiting (existing)
  // ...
}
```

New file `src/lib/telegram-gate.ts`:

```typescript
import { NextRequest, NextResponse } from 'next/server';
import { verifySessionCookie, safeRedirect } from './telegram-auth';

export async function checkTelegramGate(request: NextRequest): Promise<NextResponse | null> {
  const { pathname } = request.nextUrl;

  // Fail closed if required env vars are missing (see todo-014)
  const secret = process.env.PREVIEW_SESSION_SECRET;
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!secret || !botToken) {
    console.error('[telegram-gate] Missing required env vars');
    return new NextResponse('Preview gate misconfigured', { status: 503 });
  }

  // Bypass token for CI/agents (see todo-022)
  const bypassToken = process.env.PREVIEW_BYPASS_TOKEN;
  if (bypassToken && request.headers.get('x-preview-bypass') === bypassToken) {
    return null; // pass through
  }

  // Auth routes are always allowed
  if (pathname.startsWith('/auth') || pathname.startsWith('/api/auth')) {
    return null;
  }

  // Check session cookie
  const cookie = request.cookies.get('preview_session')?.value;
  const valid = cookie ? await verifySessionCookie(cookie, secret) : false;

  if (!valid) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const redirectPath = pathname + request.nextUrl.search;
    const loginUrl = new URL('/auth/login', request.url);
    loginUrl.searchParams.set('redirect', safeRedirect(redirectPath));
    return NextResponse.redirect(loginUrl);
  }

  return null; // authenticated — pass through
}
```

**Benefits:**
- Middleware remains clean (one function call)
- `telegram-gate.ts` is unit-testable in isolation
- All gate concerns in one place

## Technical Details

**Affected files:**
- `src/middleware.ts` — replace inline gate with `checkTelegramGate(request)` call
- `src/lib/telegram-gate.ts` — new file with extracted gate logic

## Acceptance Criteria

- [ ] `src/lib/telegram-gate.ts` contains all gate logic
- [ ] `src/middleware.ts` calls `checkTelegramGate()` in one line
- [ ] Gate behavior is unchanged
- [ ] `telegram-gate.ts` can be tested without Next.js routing context

## Work Log

### 2026-03-27 - Code Review Discovery

**By:** Architecture Strategist
