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
      .select("*")
      .order("idx_menjometre", { ascending: false, nullsFirst: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500, headers: CORS_HEADERS });
    }

    return NextResponse.json({ parties: data }, { headers: CORS_HEADERS });
  }

  if (view === "politicians") {
    const party = sp.get("party");
    const limit = Math.min(Math.max(1, parseInt(sp.get("limit") ?? "50", 10) || 50), 500);
    const sortBy = sp.get("sort_by") ?? "score_total";

    let query = supabase
      .from("politicians")
      .select("id, name, party, peer_group, position, department, salary_eur, score_opacitat, score_xarxa_control, score_efecte_carrec, score_acumulacio, score_retribucio, score_total, is_highlighted, years_in_office, source")
      .not("score_total", "is", null);

    if (party) {
      query = query.eq("party", party);
    }

    const validSorts = ["score_total", "score_acumulacio", "score_efecte_carrec", "score_xarxa_control", "salary_eur", "years_in_office"];
    const sortField = validSorts.includes(sortBy) ? sortBy : "score_total";
    query = query.order(sortField, { ascending: false, nullsFirst: false }).limit(limit);

    const { data, error } = await query;
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500, headers: CORS_HEADERS });
    }

    return NextResponse.json({ politicians: data }, {
      headers: { ...CORS_HEADERS, "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" },
    });
  }

  return NextResponse.json({ error: "Invalid view parameter" }, { status: 400, headers: CORS_HEADERS });
}
