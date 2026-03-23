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

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ name: string }> },
) {
  const limited = rateLimit(request, "politician-efecte", RATE_LIMITS.standard);
  if (limited) return limited;

  const { name } = await params;
  const decoded = decodeURIComponent(name).trim();
  const normalized = decoded.toUpperCase();

  const supabase = createServerClient();

  // Resolve politician
  let politicianId: string | null = null;

  const { data: exact } = await supabase
    .from("politicians")
    .select("id")
    .eq("name_normalized", normalized)
    .limit(1)
    .single();

  if (exact) {
    politicianId = exact.id;
  } else {
    const { data: partial } = await supabase
      .from("politicians")
      .select("id")
      .ilike("name_normalized", `%${normalized}%`)
      .limit(1)
      .single();

    if (partial) politicianId = partial.id;
  }

  if (!politicianId) {
    return NextResponse.json(
      { error: "Politician not found" },
      { status: 404, headers: CORS_HEADERS },
    );
  }

  const { data, error } = await supabase
    .from("political_efecte_carrec")
    .select("earliest_legislature, latest_legislature, earliest_net, latest_net, change_eur, change_pct, estimated_salary_total, efecte_ratio")
    .eq("politician_id", politicianId)
    .limit(1)
    .single();

  if (error || !data) {
    return NextResponse.json(
      { error: "No data available" },
      { status: 404, headers: CORS_HEADERS },
    );
  }

  return NextResponse.json(data, { headers: CORS_HEADERS });
}
