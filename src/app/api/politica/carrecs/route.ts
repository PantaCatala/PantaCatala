import { createServerClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const page = parseInt(searchParams.get("page") ?? "1", 10);
  const q = searchParams.get("q") || null;
  const tipus = searchParams.get("tipus") || null;
  const partit = searchParams.get("partit") || null;
  const sort = searchParams.get("sort") || "salary";
  const dept = searchParams.get("dept") || null;

  const supabase = createServerClient();
  const { data, error } = await supabase.rpc("get_politica_carrecs", {
    p_limit: 50,
    p_offset: (page - 1) * 50,
    p_search: q,
    p_tipus: tipus,
    p_partit: partit,
    p_sort: sort,
    p_dept: dept,
    p_only_active: false,
  });

  if (error) {
    console.error("get_politica_carrecs error:", error);
    return NextResponse.json({ data: [], total: 0 }, { status: 500 });
  }

  const rows = data ?? [];
  const total = rows.length > 0 ? Number(rows[0].total_count) : 0;

  return NextResponse.json({ data: rows, total });
}
