---
status: complete
priority: p2
issue_id: "016"
tags: [code-review, telegram-gate, ux, getchatmember]
dependencies: []
---

# Handle getChatMember "user not found" when user hasn't /started the bot

## Problem Statement

`getChatMember` requires the user to have previously sent `/start` to the bot. Even for public channels, if the user has never interacted with the bot directly, Telegram returns a 400 error with `{"ok":false,"error_code":400,"description":"Bad Request: user not found"}`. This is a silent failure in the current plan — the callback handler will reject a valid channel member simply because they haven't messaged the bot.

This is a significant UX gap: a real channel member who hasn't started the bot will be redirected to the login page in a loop with no explanation.

## Findings

- Best Practices Researcher: "getChatMember requires the user to have started the bot. For public channel gates, the bot must be added as admin AND the user must have /started it."
- The current plan does not handle the 400 "user not found" case distinctly from "not a member"
- This affects cold-start users who are valid channel members but have never opened the bot

## Proposed Solutions

### Option 1: Detect "user not found" and redirect to `/auth/login?error=bot_not_started` (Recommended)

In the callback route, distinguish the error:

```typescript
// src/app/api/auth/telegram/callback/route.ts
const memberStatus = await getChatMember(userId, botToken, channelId);

if (memberStatus === 'not_found') {
  // User hasn't started the bot — show instructions
  return NextResponse.redirect(new URL('/auth/login?error=bot_not_started', request.url));
}
if (!memberStatus || !['member', 'administrator', 'creator', 'restricted_member'].includes(memberStatus)) {
  return NextResponse.redirect(new URL('/auth/login?error=not_member', request.url));
}
```

And in `telegram-auth.ts`:

```typescript
export async function getChatMember(
  userId: number,
  botToken: string,
  channelId: string
): Promise<'member' | 'administrator' | 'creator' | 'restricted_member' | 'not_member' | 'not_found'> {
  const url = `https://api.telegram.org/bot${botToken}/getChatMember?chat_id=${channelId}&user_id=${userId}`;
  const res = await fetch(url);

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    if (res.status === 400 && body?.description?.includes('user not found')) {
      return 'not_found';
    }
    throw new Error(`getChatMember failed: ${res.status}`);
  }

  const data = await res.json();
  const status = data.result?.status;
  if (status === 'restricted' && data.result?.is_member) return 'restricted_member';
  if (['member', 'administrator', 'creator'].includes(status)) return status;
  return 'not_member';
}
```

On the login page, show different error messages per error code:
- `bot_not_started`: "Please start the bot first: open @BotUsername and send /start, then try again"
- `not_member`: "You must be a member of @channelname to access the preview"

**Pros:** Clear user instructions. Distinguishes "wrong user" from "missing bot interaction".
**Cons:** Adds one more error state to the login page UI.
**Effort:** 1 hour
**Risk:** Low

---

### Option 2: Add bot /start link to the login page proactively

On the login page, below the "Login with Telegram" button, show:
"Before logging in, make sure you've started the bot: [Start @BotName](https://t.me/BotName?start=preview)"

**Pros:** Prevents the error before it happens.
**Cons:** Adds cognitive load for users who already started the bot.
**Effort:** 30 min
**Risk:** Low

---

### Option 3: Accept the failure silently (not recommended)

Treat "user not found" the same as "not a member" — both redirect to `/auth/login?error=not_member`.

**Pros:** No additional code.
**Cons:** A valid channel member who hasn't started the bot sees "you must join the channel" and is confused.
**Risk:** Medium (bad UX for legitimate users)

## Technical Details

**Affected files:**
- `src/lib/telegram-auth.ts` — expand `getChatMember` return type, handle 400 case
- `src/app/api/auth/telegram/callback/route.ts` — distinguish `not_found` from `not_member`
- `src/app/auth/login/page.tsx` — render different message for `bot_not_started` error param

## Acceptance Criteria

- [ ] `getChatMember` returns `'not_found'` when Telegram responds with "user not found"
- [ ] Callback redirects to `/auth/login?error=bot_not_started` for `not_found` status
- [ ] Login page shows instructions to /start the bot when `error=bot_not_started`
- [ ] Valid channel member who has started the bot still gets access normally

## Work Log

### 2026-03-27 - Code Review Discovery

**By:** Best Practices Researcher
