import { NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@/lib/supabase/server";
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
  const limited = rateLimit(request, "stats", RATE_LIMITS.standard);
  if (limited) return limited;
  const supabase = createServerClient();

  const [{ data: stats, error: statsError }, { data: syncLog }] = await Promise.all([
    supabase.rpc("get_homepage_stats").single<{
      total_amount: number;
      entity_count: number;
      grant_count: number;
      contract_amount: number;
      contract_count: number;
      contractor_count: number;
      recent_first_year: number;
      recent_last_year: number;
    }>(),
    supabase
      .from("data_sync_log")
      .select("finished_at")
      .order("finished_at", { ascending: false })
      .limit(1),
  ]);

  if (statsError || !stats) {
    return NextResponse.json(
      { error: "Stats unavailable" },
      { status: 500, headers: CORS_HEADERS },
    );
  }

  // Get scored entity count
  const { count: scoredCount } = await supabase
    .from("entities")
    .select("id", { count: "planned", head: true })
    .gt("menjometre_score", 0);

  const result = {
    total_entities: stats.entity_count,
    total_grants: stats.grant_count,
    total_amount: stats.total_amount,
    total_contracts: stats.contract_count,
    total_contract_amount: stats.contract_amount,
    scored_entities: scoredCount ?? 0,
    date_range: {
      first_year: stats.recent_first_year,
      last_year: stats.recent_last_year,
    },
    last_sync: syncLog?.[0]?.finished_at ?? null,
  };

  return NextResponse.json(result, { headers: CORS_HEADERS });
}
