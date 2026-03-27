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
  const limited = rateLimit(request, "politician", RATE_LIMITS.standard);
  if (limited) return limited;

  const { name } = await params;
  const decoded = decodeURIComponent(name).trim();

  if (decoded.length < 2) {
    return NextResponse.json(
      { error: "Name must be at least 2 characters" },
      { status: 400, headers: CORS_HEADERS },
    );
  }

  const supabase = createServerClient();
  const normalized = decoded.toUpperCase();
  const escapedNormalized = normalized.replace(/[%_\\]/g, "\\$&");

  const { data: politician, error } = await supabase
    .from("politicians")
    .select("*")
    .eq("name_normalized", normalized)
    .limit(1)
    .single();

  if (error || !politician) {
    const { data: partial } = await supabase
      .from("politicians")
      .select("*")
      .ilike("name_normalized", `%${escapedNormalized}%`)
      .limit(1)
      .single();

    if (!partial) {
      return NextResponse.json(
        { error: "Politician not found" },
        { status: 404, headers: CORS_HEADERS },
      );
    }

    return buildResponse(supabase, partial);
  }

  return buildResponse(supabase, politician);
}

async function buildResponse(
  supabase: ReturnType<typeof createServerClient>,
  politician: Record<string, unknown>,
) {
  const politicianId = politician.id as string;

  const [vinclesRes, declRes] = await Promise.all([
    supabase
      .from("political_conflicts")
      .select("id", { count: "exact", head: true })
      .eq("politician_id", politicianId),
    supabase
      .from("political_declarations")
      .select("id", { count: "exact", head: true })
      .eq("politician_id", politicianId),
  ]);

  return NextResponse.json({
    name: politician.name,
    party: politician.party,
    position: politician.position,
    department: politician.department,
    salary_eur: politician.salary_eur,
    score_total: politician.score_total,
    score_opacitat: politician.score_opacitat,
    score_conflicte: politician.score_conflicte,
    score_efecte_carrec: politician.score_efecte_carrec,
    score_acumulacio: politician.score_acumulacio,
    score_retribucio: politician.score_retribucio,
    vincles_count: vinclesRes.count ?? 0,
    declarations_count: declRes.count ?? 0,
  }, { headers: CORS_HEADERS });
}
