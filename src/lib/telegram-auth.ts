/**
 * Telegram auth utilities — Web Crypto only, Edge Runtime safe.
 * Never import Node.js crypto here.
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface TelegramAuthParams {
  id: string;
  first_name: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
  auth_date: string;
  hash: string;
}

export type ChatMemberStatus =
  | "member"
  | "administrator"
  | "creator"
  | "restricted_member"
  | "not_member"
  | "not_found"; // user hasn't /started the bot

export interface PreviewSessionPayload {
  uid: number;
  exp: number;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

export const MAX_AUTH_AGE_SECONDS = 300; // 5-minute replay window
const COOKIE_MAX_AGE = 7 * 24 * 60 * 60; // 7 days in seconds

const enc = new TextEncoder();

// ---------------------------------------------------------------------------
// HMAC key — hoisted, lazy, one importKey per isolate lifecycle
// ---------------------------------------------------------------------------

let _verifyKeyPromise: Promise<CryptoKey> | null = null;
let _signKeyPromise: Promise<CryptoKey> | null = null;

async function getTelegramHmacKey(): Promise<CryptoKey> {
  if (!_verifyKeyPromise) {
    _verifyKeyPromise = (async () => {
      const botToken = process.env.TELEGRAM_BOT_TOKEN;
      if (!botToken) throw new Error("TELEGRAM_BOT_TOKEN is not set");
      // secret_key = SHA-256(bot_token) — plain digest, NOT HMAC
      const secretBytes = await crypto.subtle.digest("SHA-256", enc.encode(botToken));
      return crypto.subtle.importKey(
        "raw",
        secretBytes,
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["verify"]
      );
    })();
  }
  return _verifyKeyPromise;
}

async function getSessionKey(): Promise<CryptoKey> {
  if (!_signKeyPromise) {
    _signKeyPromise = (async () => {
      const secret = process.env.PREVIEW_SESSION_SECRET;
      if (!secret || secret.length < 32) {
        throw new Error("PREVIEW_SESSION_SECRET must be at least 32 characters");
      }
      return crypto.subtle.importKey(
        "raw",
        enc.encode(secret),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign", "verify"]
      );
    })();
  }
  return _signKeyPromise;
}

// ---------------------------------------------------------------------------
// Hash verification
// ---------------------------------------------------------------------------

export async function verifyTelegramHash(params: TelegramAuthParams): Promise<boolean> {
  const { hash, ...rest } = params;

  if (!hash || !/^[0-9a-f]{64}$/i.test(hash)) return false;

  // Build data-check-string: sorted key=value pairs (excluding hash), joined by \n
  // Omit undefined optional fields
  const dataCheckString = (
    Object.keys(rest) as (keyof typeof rest)[]
  )
    .filter((k) => rest[k] !== undefined)
    .sort()
    .map((k) => `${k}=${rest[k]}`)
    .join("\n");

  const hmacKey = await getTelegramHmacKey();

  // Parse hex → bytes — byte-by-byte loop (no spread overflow)
  const hexPairs = hash.match(/[0-9a-f]{2}/gi)!;
  const hashBytes = new Uint8Array(hexPairs.map((h) => parseInt(h, 16)));

  // crypto.subtle.verify args: (algorithm, key, signature, data)
  return crypto.subtle.verify("HMAC", hmacKey, hashBytes, enc.encode(dataCheckString));
}

// ---------------------------------------------------------------------------
// auth_date freshness
// ---------------------------------------------------------------------------

export function isAuthDateFresh(authDate: string): boolean {
  const ts = parseInt(authDate, 10);
  if (!Number.isFinite(ts) || ts <= 0) return false;
  const ageSeconds = Math.floor(Date.now() / 1000) - ts;
  return ageSeconds >= 0 && ageSeconds <= MAX_AUTH_AGE_SECONDS;
}

// ---------------------------------------------------------------------------
// Session cookie — format: {uid}:{exp}:{hex(HMAC-SHA256)}
// ---------------------------------------------------------------------------

export async function signSessionCookie(uid: number, exp: number): Promise<string> {
  const payload = `${uid}:${exp}`;
  const sigBuffer = await crypto.subtle.sign("HMAC", await getSessionKey(), enc.encode(payload));
  const sig = Array.from(new Uint8Array(sigBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `${payload}:${sig}`;
}

export async function verifySessionCookie(
  token: string
): Promise<PreviewSessionPayload | null> {
  const parts = token.split(":");
  if (parts.length !== 3) return null;
  const [uidStr, expStr, sig] = parts;

  // Expiry check first (cheap)
  const exp = parseInt(expStr, 10);
  if (!Number.isFinite(exp) || Date.now() / 1000 > exp) return null;

  // Validate hex sig format
  if (!/^[0-9a-f]{64}$/i.test(sig)) return null;

  const payload = `${uidStr}:${expStr}`;
  const sigBytes = new Uint8Array(sig.match(/[0-9a-f]{2}/gi)!.map((h) => parseInt(h, 16)));

  const valid = await crypto.subtle.verify(
    "HMAC",
    await getSessionKey(),
    sigBytes,
    enc.encode(payload)
  );
  if (!valid) return null;

  const uid = parseInt(uidStr, 10);
  if (!Number.isFinite(uid) || uid <= 0) return null;

  return { uid, exp };
}

export function buildSessionCookieHeader(token: string): string {
  return `preview_session=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${COOKIE_MAX_AGE}`;
}

// ---------------------------------------------------------------------------
// getChatMember
// ---------------------------------------------------------------------------

export async function getChatMember(
  userId: number,
  channelId: string
): Promise<ChatMemberStatus> {
  if (!Number.isInteger(userId) || userId <= 0) return "not_member";

  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken) throw new Error("TELEGRAM_BOT_TOKEN is not set");

  const url =
    `https://api.telegram.org/bot${botToken}/getChatMember` +
    `?chat_id=${encodeURIComponent(channelId)}&user_id=${userId}`;

  const res = await fetch(url, { next: { revalidate: 0 } });

  if (!res.ok) {
    const body = await res.json().catch(() => ({})) as { description?: string };
    if (res.status === 400 && body?.description?.includes("user not found")) {
      return "not_found";
    }
    throw new Error(`getChatMember failed: ${res.status}`);
  }

  const data = await res.json() as {
    ok: boolean;
    result?: { status: string; is_member?: boolean };
  };

  if (!data.ok || !data.result) return "not_member";

  const { status, is_member } = data.result;
  if (status === "restricted") return is_member ? "restricted_member" : "not_member";
  if (["member", "administrator", "creator"].includes(status)) {
    return status as ChatMemberStatus;
  }
  return "not_member";
}

// ---------------------------------------------------------------------------
// Open redirect safety
// ---------------------------------------------------------------------------

export function safeRedirect(redirect: string | null | undefined): string {
  if (!redirect) return "/";

  // Decode before checking — prevents %2F%2F, %3A bypass
  let decoded: string;
  try {
    decoded = decodeURIComponent(redirect);
  } catch {
    return "/";
  }

  if (decoded === "/") return "/";
  // Must start with / followed by a non-slash, non-backslash character
  // Rejects: //evil.com, \/evil.com, /\evil.com
  if (!/^\/[^/\\]/.test(decoded)) return "/";
  // Must not contain protocol separator
  if (decoded.includes("://") || decoded.includes(":")) return "/";

  return decoded;
}
