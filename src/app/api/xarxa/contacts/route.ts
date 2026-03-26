import { NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@/lib/supabase/server";
import { rateLimit, RATE_LIMITS } from "@/lib/rate-limit";

export async function GET(request: NextRequest) {
  const limited = rateLimit(request, "xarxa", RATE_LIMITS.standard);
  if (limited) return limited;

  const params = request.nextUrl.searchParams;
  const search = params.get("search")?.trim().slice(0, 200) || null;
  const offset = Math.max(0, parseInt(params.get("offset") ?? "0", 10) || 0);
  const limit = Math.min(100, Math.max(1, parseInt(params.get("limit") ?? "50", 10) || 50));

  const supabase = createServerClient();

  const { data, error } = await supabase.rpc("get_top_contacts_v3", {
    lim: limit,
    p_offset: offset,
    p_search: search,
  });

  if (error) {
    console.error("get_top_contacts_v3 error:", error);
    return NextResponse.json({ contacts: [], total_count: 0 });
  }

  const rows = data ?? [];
  const total_count = rows.length > 0 ? Number(rows[0].total_count) : 0;

  return NextResponse.json({
    contacts: rows.map((r: Record<string, unknown>) => ({
      person_name: r.person_name,
      entity_count: Number(r.entity_count),
      total_connections: Number(r.total_connections),
      max_strength: Number(r.max_strength),
      total_amount: Number(r.total_amount),
      entity_slugs: r.entity_slugs,
      entity_names: r.entity_names,
    })),
    total_count,
  });
}
