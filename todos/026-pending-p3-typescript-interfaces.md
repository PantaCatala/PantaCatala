---
status: pending
priority: p3
issue_id: "026"
tags: [code-review, typescript, telegram-gate, type-safety]
dependencies: []
---

# Add TypeScript interfaces for Telegram auth types

## Problem Statement

The Telegram callback route and auth library use `Record<string, string>` and inline object types for Telegram's response shapes. The TypeScript Reviewer flagged this as a type safety gap — untyped API responses mean typos in field names (`data.result.statuss`) are not caught at compile time.

## Proposed Solution

Add interfaces in `src/lib/telegram-auth.ts` (or a co-located `telegram-auth.types.ts`):

```typescript
// Telegram Login Widget query params
export interface TelegramAuthParams {
  id: string;
  first_name: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
  auth_date: string;
  hash: string;
}

// getChatMember API response
export interface TelegramGetChatMemberResponse {
  ok: boolean;
  result?: {
    status: 'creator' | 'administrator' | 'member' | 'restricted' | 'left' | 'kicked';
    is_member?: boolean; // only present for 'restricted' status
    user: {
      id: number;
      first_name: string;
      username?: string;
    };
  };
  error_code?: number;
  description?: string;
}

// Session cookie payload
export interface SessionPayload {
  uid: number;
  exp: number;
}
```

Use these types in function signatures:

```typescript
export async function verifyTelegramHash(params: TelegramAuthParams): Promise<boolean>
export async function getChatMember(userId: number, ...): Promise<ChatMemberStatus>
export function signSessionCookie(payload: SessionPayload): Promise<string>
export function verifySessionCookie(token: string): Promise<SessionPayload | null>
```

## Technical Details

**Affected files:**
- `src/lib/telegram-auth.ts` — add interfaces + update function signatures

**Note on `TelegramAuthParams`:** The `id` field from Telegram's widget is a string in the URL params (all query params are strings), but it represents a numeric user ID. Parse with `parseInt(params.id, 10)` when passing to `getChatMember`.

## Acceptance Criteria

- [ ] `TelegramAuthParams`, `TelegramGetChatMemberResponse`, `SessionPayload` interfaces exported from `telegram-auth.ts`
- [ ] No `Record<string, string>` or `any` types in telegram auth code
- [ ] `npm run build` passes with strict TypeScript

## Work Log

### 2026-03-27 - Code Review Discovery

**By:** TypeScript Reviewer
