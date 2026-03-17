import { NextRequest, NextResponse } from "next/server";
import { EQUIVALENCES } from "@/lib/equivalences";
import { rateLimit, RATE_LIMITS } from "@/lib/rate-limit";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(request: NextRequest) {
  const limited = rateLimit(request, "equivalencies", RATE_LIMITS.standard);
  if (limited) return limited;

  const amountStr = request.nextUrl.searchParams.get("amount");

  if (!amountStr) {
    return NextResponse.json(
      { error: "Missing required parameter: amount" },
      { status: 400, headers: CORS_HEADERS },
    );
  }

  const amount = parseFloat(amountStr);

  if (isNaN(amount) || amount < 0) {
    return NextResponse.json(
      { error: "amount must be a positive number" },
      { status: 400, headers: CORS_HEADERS },
    );
  }

  const equivalencies = EQUIVALENCES
    .map((eq) => ({
      key: eq.key,
      label: eq.label,
      icon: eq.icon,
      count: Math.floor(amount / eq.annualCost),
      annual_cost: eq.annualCost,
      tier: eq.tier,
      source: eq.source,
    }))
    .filter((e) => e.count >= 1);

  return NextResponse.json({ amount, equivalencies }, { headers: CORS_HEADERS });
}
