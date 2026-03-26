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
  const limited = rateLimit(request, "politician-vincles", RATE_LIMITS.standard);
  if (limited) return limited;

  const { name } = await params;
  const decoded = decodeURIComponent(name).trim();
  const normalized = decoded.toUpperCase();

  const supabase = createServerClient();
  const escapedNormalized = normalized.replace(/[%_\\]/g, "\\$&");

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
      .ilike("name_normalized", `%${escapedNormalized}%`)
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
    .from("political_conflicts")
    .select("company_name, company_nif, borme_role, borme_role_type, entity_name, grants_eur, contracts_eur, total_public_funds, date_start, date_end")
    .eq("politician_id", politicianId)
    .order("total_public_funds", { ascending: false });

  if (error) {
    return NextResponse.json(
      { error: "Failed to fetch vincles" },
      { status: 500, headers: CORS_HEADERS },
    );
  }

  // Filter company_nif: only expose if it matches company CIF pattern (A-W prefix).
  // Personal DNIs (0-9/X/Y/Z prefix) are never returned.
  const companyCifPattern = /^[A-W]/i;
  const filtered = (data ?? []).map((row) => ({
    ...row,
    company_nif: typeof row.company_nif === "string" && companyCifPattern.test(row.company_nif)
      ? row.company_nif
      : null,
  }));

  return NextResponse.json(filtered, { headers: CORS_HEADERS });
}
