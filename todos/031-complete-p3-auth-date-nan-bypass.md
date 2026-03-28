---
status: pending
priority: p3
issue_id: "031"
tags: [code-review, security, telegram-gate, auth]
dependencies: [013]
---

# Validate auth_date is a finite positive integer (NaN bypass)

## Problem Statement

`isAuthDateFresh()` uses `parseInt(authDate, 10)`. When `authDate` is a non-numeric string, `parseInt` returns `NaN`. Then:

```typescript
const ageSeconds = Math.floor(Date.now() / 1000) - NaN; // = NaN
return ageSeconds >= 0 && ageSeconds <= MAX_AUTH_AGE_SECONDS; // NaN >= 0 = false
```

`NaN >= 0` is `false` — so the function correctly returns `false` for malformed input. This means the NaN case is NOT a bypass — the check fails closed. However:

```typescript
// Edge case: auth_date = "0"
parseInt("0", 10) = 0
ageSeconds = Math.floor(Date.now() / 1000) - 0 ≈ 1743000000
return 1743000000 >= 0 && 1743000000 <= 300 // false — correct
```

And:
```typescript
// Edge case: auth_date = "-1" (negative)
parseInt("-1", 10) = -1
ageSeconds = currentUnix - (-1) = currentUnix + 1 ≈ 1743000001
// ageSeconds >= 0 = true; ageSeconds <= 300 = false → correct
```

The main gap is the `ageSeconds >= 0` check which is intended to block **future timestamps** (clock skew attack), where `auth_date` is set to a future Unix timestamp. This check IS needed and IS in the plan.

The secondary concern (explicit NaN guard) is belt-and-suspenders but makes the code's intent clearer.

## Proposed Fix

Add explicit finite/positive validation before arithmetic:

```typescript
export function isAuthDateFresh(authDate: string): boolean {
  const ts = parseInt(authDate, 10);
  if (!Number.isFinite(ts) || ts <= 0) return false;
  const ageSeconds = Math.floor(Date.now() / 1000) - ts;
  return ageSeconds >= 0 && ageSeconds <= MAX_AUTH_AGE_SECONDS;
}
```

`Number.isFinite(NaN)` = false, `Number.isFinite(Infinity)` = false, `Number.isFinite(-1)` = true (hence the `ts <= 0` check for the epoch/negative case).

## Technical Details

**Affected files:**
- `src/lib/telegram-auth.ts` — `isAuthDateFresh()` (see also todo-013)

## Acceptance Criteria

- [ ] `isAuthDateFresh("abc")` returns `false`
- [ ] `isAuthDateFresh("0")` returns `false`
- [ ] `isAuthDateFresh("-100")` returns `false`
- [ ] `isAuthDateFresh(String(Math.floor(Date.now()/1000)))` returns `true`
- [ ] `isAuthDateFresh(String(Math.floor(Date.now()/1000) + 100))` returns `false` (future TS)

## Work Log

### 2026-03-27 - Code Review Discovery

**By:** Security Sentinel (LOW)
