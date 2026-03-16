import { NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get("q")?.trim() ?? "";

  if (q.length < 2) {
    return NextResponse.json([]);
  }

  const supabase = createServerClient();

  const { data, error } = await supabase.rpc("search_all", { p_query: q });

  if (error) {
    console.error("search_all error:", error);
    return NextResponse.json([]);
  }

  return NextResponse.json(
    (data ?? []).map((r: Record<string, unknown>) => ({
      type: r.result_type,
      identifier: r.identifier,
      name: r.display_name,
      cif: r.cif,
      total_amount: r.amount,
      municipality: r.municipality,
      entity_count: r.entity_count,
    }))
  );
}
