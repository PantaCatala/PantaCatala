import { NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@/lib/supabase/server";
import { rateLimit, RATE_LIMITS } from "@/lib/rate-limit";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const SELECT_FIELDS = [
  "slug", "cif", "name", "beneficiary_type",
  "municipality", "comarca",
  "total_amount", "total_grants", "first_grant_year", "last_grant_year",
  "total_contracts", "total_contract_amount", "total_public_funds",
  "menjometre_score", "score_volume", "score_frequency",
  "score_concentration", "score_recurrence", "score_dominance", "score_accountability",
  "sole_source_pct", "fragmentation_risk", "contract_risk_score",
  "is_premsa", "is_tercer_sector", "is_person", "is_partit_sindicat", "is_public_admin",
].join(", ");

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(request: NextRequest) {
  const limited = rateLimit(request, "top", RATE_LIMITS.standard);
  if (limited) return limited;

  const sp = request.nextUrl.searchParams;
  const limit = Math.min(Math.max(1, parseInt(sp.get("limit") ?? "10", 10) || 10), 100);
  const sortBy = sp.get("sort_by") ?? "score";
  const type = sp.get("type") ?? "all";
  const yearStr = sp.get("year");
  const year = yearStr ? parseInt(yearStr, 10) : null;

  if (year !== null && (isNaN(year) || year < 1900 || year > 2100)) {
    return NextResponse.json({ error: "Invalid year parameter" }, { status: 400, headers: CORS_HEADERS });
  }

  const supabase = createServerClient();

  let query = supabase
    .from("entities")
    .select(SELECT_FIELDS)
    .gt("total_grants", 0);

  // Type filter
  if (type === "premsa") {
    query = query.eq("is_premsa", true);
  } else if (type === "tercer_sector") {
    query = query.eq("is_tercer_sector", true);
  } else if (type === "partit_sindicat") {
    query = query.eq("is_partit_sindicat", true);
  } else if (type === "admin_publica") {
    query = query.eq("is_public_admin", true);
  }

  // Year filter: entities active during that year
  if (year) {
    query = query.lte("first_grant_year", year).gte("last_grant_year", year);
  }

  // Sort
  if (sortBy === "amount") {
    query = query.order("total_public_funds", { ascending: false });
  } else if (sortBy === "contracts") {
    query = query.order("total_contract_amount", { ascending: false });
  } else {
    // Default: score
    query = query.gt("menjometre_score", 0).order("menjometre_score", { ascending: false });
  }

  const { data, error } = await query.limit(limit) as { data: Record<string, unknown>[] | null; error: { message: string } | null };

  if (error) {
    return NextResponse.json({ error: "Failed to fetch data" }, { status: 500, headers: CORS_HEADERS });
  }

  const results = (data ?? []).map((e) => ({
    ...e,
    url: `https://menjometre.cat/entitat/${String(e.slug).toLowerCase()}`,
  }));

  return NextResponse.json(results, { headers: CORS_HEADERS });
}
