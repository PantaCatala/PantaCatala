import { NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@/lib/supabase/server";
import { rateLimit, RATE_LIMITS } from "@/lib/rate-limit";

export async function GET(request: NextRequest) {
  const limited = rateLimit(request, "search", RATE_LIMITS.standard);
  if (limited) return limited;

  const q = request.nextUrl.searchParams.get("q")?.trim().slice(0, 200) ?? "";

  if (q.length < 2) {
    return NextResponse.json([]);
  }

  const host = request.headers.get("host") ?? "";
  const isProd = host === "menjometre.cat";

  const supabase = createServerClient();

  const [entityResult, politicianResult] = await Promise.all([
    supabase.rpc("search_all", { p_query: q }),
    isProd
      ? Promise.resolve({ data: [], error: null })
      : supabase
          .from("politicians")
          .select("id, slug, name, effective_party, peer_group, is_active, pctl_rank")
          .ilike("name", `%${q}%`)
          .order("pctl_rank", { ascending: false, nullsFirst: false })
          .limit(5),
  ]);

  if (entityResult.error) {
    console.error("search_all error:", entityResult.error);
  }

  const entities = (entityResult.data ?? []).map((r: Record<string, unknown>) => ({
    type: r.result_type as string,
    identifier: r.identifier as string,
    name: r.display_name as string,
    cif: r.cif as string | null,
    total_amount: r.amount as number | null,
    municipality: r.municipality as string | null,
    entity_count: r.entity_count as number | null,
    party: null,
    role: null,
    is_active: null,
  }));

  const politicians = (politicianResult.data ?? []).map((r) => ({
    type: "politician",
    identifier: (r.slug ?? r.id) as string,
    name: r.name as string,
    cif: null,
    total_amount: null,
    municipality: null,
    entity_count: null,
    party: r.effective_party as string | null,
    role: r.peer_group as string | null,
    is_active: r.is_active as boolean | null,
  }));

  return NextResponse.json([...entities, ...politicians]);
}
