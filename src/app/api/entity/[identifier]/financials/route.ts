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
  { params }: { params: Promise<{ identifier: string }> },
) {
  const limited = rateLimit(request, "financials", RATE_LIMITS.standard);
  if (limited) return limited;

  const { identifier } = await params;

  if (!identifier || identifier.length < 2) {
    return NextResponse.json(
      { error: "Identifier must be at least 2 characters" },
      { status: 400, headers: CORS_HEADERS },
    );
  }

  const supabase = createServerClient();
  const decoded = decodeURIComponent(identifier);

  // Resolve entity ID
  const { data: entity } = await supabase
    .from("entities")
    .select("id")
    .or(`cif.eq.${decoded.toUpperCase()},slug.eq.${decoded},slug.eq.${decoded.toUpperCase()}`)
    .limit(1)
    .single();

  if (!entity) {
    return NextResponse.json(
      { error: "Entity not found" },
      { status: 404, headers: CORS_HEADERS },
    );
  }

  const { data, error } = await supabase
    .from("entity_financials_yearly")
    .select("year, revenue, grant_income, personnel_cost, grant_dependency_pct, personnel_cost_pct, source")
    .eq("entity_id", entity.id)
    .order("year", { ascending: false });

  if (error) {
    return NextResponse.json(
      { error: "Failed to fetch financials" },
      { status: 500, headers: CORS_HEADERS },
    );
  }

  return NextResponse.json(data ?? [], { headers: CORS_HEADERS });
}
