import { NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@/lib/supabase/server";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const view = sp.get("view") ?? "parties"; // "parties" | "politicians"

  const supabase = createServerClient();

  if (view === "parties") {
    const { data, error } = await supabase
      .from("party_scores")
      .select("id, party, entity_slug, politician_count, avg_years_in_office, median_salary, total_salary_mass, active_count")
      .order("total_salary_mass", { ascending: false, nullsFirst: false });

    if (error) {
      console.error("Politics API error (parties):", error.message);
      return NextResponse.json({ error: "Error intern del servidor" }, { status: 500, headers: CORS_HEADERS });
    }

    return NextResponse.json({ parties: data }, { headers: CORS_HEADERS });
  }

  if (view === "politicians") {
    const party = sp.get("party");
    const limit = Math.min(Math.max(1, parseInt(sp.get("limit") ?? "50", 10) || 50), 1000);
    const sortBy = sp.get("sort_by") ?? "years_in_office";

    let query = supabase
      .from("politicians")
      .select("id, slug, name, party, effective_party, peer_group, position, department, salary_eur, score_total, years_in_office, accumulated_years, source, is_active, pctl_rank")
      .not("score_total", "is", null);

    if (party) {
      query = query.eq("effective_party", party);
    }

    const validSorts = ["years_in_office", "salary_eur"];
    const sortField = validSorts.includes(sortBy) ? sortBy : "years_in_office";
    query = query.order(sortField, { ascending: false, nullsFirst: false }).limit(limit);

    const { data, error } = await query;
    if (error) {
      console.error("Politics API error (politicians):", error.message);
      return NextResponse.json({ error: "Error intern del servidor" }, { status: 500, headers: CORS_HEADERS });
    }

    return NextResponse.json({ politicians: data }, {
      headers: { ...CORS_HEADERS, "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" },
    });
  }

  return NextResponse.json({ error: "Invalid view parameter" }, { status: 400, headers: CORS_HEADERS });
}
