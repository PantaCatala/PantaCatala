---
status: pending
priority: p2
issue_id: "019"
tags: [code-review, react19, telegram-gate, frontend, widget]
dependencies: []
---

# Fix Telegram widget injection for React 19 (imperative createElement, not JSX)

## Problem Statement

React 19 changed how `<script>` tags in JSX are handled. When React detects a `<script>` tag in the render tree, it hoists it to `<head>` and strips `data-*` attributes during the process. The Telegram Login Widget requires these `data-*` attributes to configure the widget:
- `data-telegram-login` (bot username)
- `data-size`
- `data-auth-url`
- `data-request-access`

If React strips these during hoisting, the widget renders as a blank script with no configuration — the Telegram server never receives the correct parameters and no login button appears.

## Proposed Solution

Use imperative `document.createElement` in a `useEffect` with a `useRef` guard to prevent double-injection in React 19's Strict Mode (which mounts twice in development):

```typescript
// src/app/auth/login/page.tsx
'use client';

import { useEffect, useRef } from 'react';

export default function LoginPage() {
  const containerRef = useRef<HTMLDivElement>(null);
  const scriptInjected = useRef(false);

  useEffect(() => {
    // Guard against React 19 Strict Mode double-mount
    if (scriptInjected.current) return;
    if (!containerRef.current) return;

    scriptInjected.current = true;

    const script = document.createElement('script');
    script.src = 'https://telegram.org/js/telegram-widget.js?22';
    script.async = true;
    script.setAttribute('data-telegram-login', process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME!);
    script.setAttribute('data-size', 'large');
    script.setAttribute('data-auth-url', `${process.env.NEXT_PUBLIC_APP_URL}/api/auth/telegram/callback`);
    script.setAttribute('data-request-access', 'write');

    containerRef.current.appendChild(script);

    return () => {
      // Cleanup on unmount (development Strict Mode)
      scriptInjected.current = false;
      if (containerRef.current) {
        containerRef.current.innerHTML = '';
      }
    };
  }, []);

  return (
    <div>
      <h1>Preview Access</h1>
      <p>Members of @channelname only.</p>
      <div ref={containerRef} />
    </div>
  );
}
```

**Why `scriptInjected = useRef(false)` and NOT `useState`?**
`useState` would trigger a re-render on set. `useRef` is mutable state without re-rendering — exactly what's needed to prevent double-injection without causing loops.

**Why cleanup sets `scriptInjected.current = false`?**
In React 19 Strict Mode, the cleanup runs between the two mounts. Setting it back to `false` allows the second mount to inject correctly, while still preventing multiple scripts from accumulating.

## Technical Details

**Affected files:**
- `src/app/auth/login/page.tsx`

**New env vars needed:**
- `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME` — the bot's @username (without @), for the `data-telegram-login` attribute
- `NEXT_PUBLIC_APP_URL` — base URL for the auth-url callback (e.g. `https://preview.menjometre.cat`)

These must be set as `NEXT_PUBLIC_` because they're used client-side. They are not secrets.

## Acceptance Criteria

- [ ] Telegram widget renders a login button on `/auth/login` in production
- [ ] Widget does not appear twice in React 19 Strict Mode (development)
- [ ] `data-telegram-login` attribute is present on the injected script element
- [ ] `data-auth-url` points to the correct callback URL
- [ ] No JSX `<script>` tag with `data-*` attributes (React would strip them)

## Work Log

### 2026-03-27 - Code Review Discovery

**By:** TypeScript Reviewer, Frontend Races Reviewer
