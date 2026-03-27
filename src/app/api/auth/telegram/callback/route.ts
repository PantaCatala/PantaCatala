import { NextResponse } from "next/server";
import { Redis } from "@upstash/redis";
import {
  TelegramAuthParams,
  MAX_AUTH_AGE_SECONDS,
  isAuthDateFresh,
  verifyTelegramHash,
  getChatMember,
  signSessionCookie,
  buildSessionCookieHeader,
  safeRedirect,
} from "@/lib/telegram-auth";

// Replay protection — reuse the existing Upstash Redis instance
const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL!,
  token: process.env.UPSTASH_REDIS_REST_TOKEN!,
});

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);

  const params: TelegramAuthParams = {
    id: searchParams.get("id") ?? "",
    first_name: searchParams.get("first_name") ?? "",
    last_name: searchParams.get("last_name") ?? undefined,
    username: searchParams.get("username") ?? undefined,
    photo_url: searchParams.get("photo_url") ?? undefined,
    auth_date: searchParams.get("auth_date") ?? "",
    hash: searchParams.get("hash") ?? "",
  };

  const loginUrl = (error: string) =>
    new URL(`/auth/login?error=${error}`, request.url);

  // 1. auth_date freshness — first check (cheap arithmetic, no crypto)
  if (!params.auth_date || !isAuthDateFresh(params.auth_date)) {
    return NextResponse.redirect(loginUrl("expired"));
  }

  // 2. HMAC verification (timing-safe via crypto.subtle)
  const valid = await verifyTelegramHash(params);
  if (!valid) {
    return new Response("Forbidden", { status: 403 });
  }

  // 3. Replay protection — atomic SET NX with 300s TTL
  const nonceCacheKey = `tg_auth_used:${params.hash}`;
  const stored = await redis.set(nonceCacheKey, "1", {
    ex: MAX_AUTH_AGE_SECONDS,
    nx: true,
  });
  if (stored === null) {
    // Key already existed — this hash was already used within the window
    return NextResponse.redirect(loginUrl("replayed"));
  }

  // 4. Channel membership check
  const userId = parseInt(params.id, 10);
  const channelId = process.env.TELEGRAM_CHANNEL_ID!;
  let memberStatus;
  try {
    memberStatus = await getChatMember(userId, channelId);
  } catch {
    return new Response("Service unavailable", { status: 503 });
  }

  if (memberStatus === "not_found") {
    return NextResponse.redirect(loginUrl("bot_not_started"));
  }
  if (!["member", "administrator", "creator", "restricted_member"].includes(memberStatus)) {
    return NextResponse.redirect(loginUrl("not_member"));
  }

  // 5. Issue session cookie
  const exp = Math.floor(Date.now() / 1000) + 7 * 24 * 60 * 60;
  const token = await signSessionCookie(userId, exp);

  // Redirect to original destination (validated via safeRedirect)
  const redirectTo = safeRedirect(searchParams.get("redirect"));
  const response = NextResponse.redirect(new URL(redirectTo, request.url));
  response.headers.set("Set-Cookie", buildSessionCookieHeader(token));
  return response;
}
