import { NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@/lib/supabase/server";
import { EQUIVALENCES } from "@/lib/equivalences";
import { rateLimit, RATE_LIMITS } from "@/lib/rate-limit";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

interface EntityRow {
  id: string;
  name: string;
  cif: string | null;
  slug: string;
  beneficiary_type: string | null;
  org_type: string | null;
  municipality: string | null;
  comarca: string | null;
  vegueria: string | null;
  total_amount: number;
  total_grants: number;
  first_grant_year: number | null;
  last_grant_year: number | null;
  total_contracts: number;
  total_contract_amount: number;
  sole_source_pct: number | null;
  fragmentation_risk: boolean | null;
  total_public_funds: number;
  menjometre_score: number;
  score_volume: number | null;
  score_frequency: number | null;
  score_concentration: number | null;
  score_recurrence: number | null;
  score_dominance: number | null;
  score_accountability: number | null;
  is_premsa: boolean;
  is_tercer_sector: boolean;
  is_person: boolean;
  is_partit_sindicat: boolean;
  is_public_admin: boolean;
  website: string | null;
  org_description: string | null;
  contract_risk_score: number | null;
  grant_dependency_pct: number | null;
  registration_date: string | null;
  has_borme_data: boolean;
  files_accounts: boolean;
  latest_account_year: number | null;
  total_convenis: number;
  total_conveni_amount: number;
  exec_compensation_total: number | null;
  first_contract_year: number | null;
  last_contract_year: number | null;
}

const ENTITY_FIELDS = [
  "id", "name", "cif", "slug", "beneficiary_type", "org_type",
  "municipality", "comarca", "vegueria",
  "total_amount", "total_grants", "first_grant_year", "last_grant_year",
  "total_contracts", "total_contract_amount", "sole_source_pct", "fragmentation_risk",
  "total_public_funds",
  "menjometre_score", "score_volume", "score_frequency",
  "score_concentration", "score_recurrence", "score_dominance", "score_accountability",
  "is_premsa", "is_tercer_sector", "is_person", "is_partit_sindicat", "is_public_admin",
  "website", "org_description",
  "contract_risk_score", "grant_dependency_pct", "registration_date",
  "has_borme_data", "files_accounts", "latest_account_year",
  "total_convenis", "total_conveni_amount",
  "exec_compensation_total",
  "first_contract_year", "last_contract_year",
].join(", ");

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

function computeEquivalencies(amount: number) {
  return EQUIVALENCES
    .map((eq) => ({ label: eq.label, icon: eq.icon, count: Math.floor(amount / eq.annualCost), annual_cost: eq.annualCost }))
    .filter((e) => e.count >= 1 && e.count <= 999);
}

async function resolveEntity(identifier: string): Promise<EntityRow | null> {
  const supabase = createServerClient();
  const upperId = identifier.toUpperCase();

  // 1. CIF lookup
  const { data: byCif } = await supabase
    .from("entities")
    .select(ENTITY_FIELDS)
    .eq("cif", upperId)
    .single();
  if (byCif) return byCif as unknown as EntityRow;

  // 2. Exact slug match
  const { data: bySlug } = await supabase
    .from("entities")
    .select(ENTITY_FIELDS)
    .eq("slug", identifier)
    .single();
  if (bySlug) return bySlug as unknown as EntityRow;

  // 3. Uppercase slug fallback
  const upperSlug = identifier.toUpperCase();
  if (upperSlug !== identifier) {
    const { data: byUpperSlug } = await supabase
      .from("entities")
      .select(ENTITY_FIELDS)
      .eq("slug", upperSlug)
      .single();
    if (byUpperSlug) return byUpperSlug as unknown as EntityRow;
  }

  // 4. Slug redirect
  const { data: redirectRow } = await supabase
    .from("slug_redirects")
    .select("cif")
    .eq("old_slug", identifier)
    .single();

  if (redirectRow) {
    const { data: redirEntity } = await supabase
      .from("entities")
      .select(ENTITY_FIELDS)
      .eq("cif", (redirectRow as unknown as { cif: string }).cif)
      .single();
    if (redirEntity) return redirEntity as unknown as EntityRow;
  }

  return null;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ identifier: string }> },
) {
  const limited = rateLimit(request, "entity", RATE_LIMITS.standard);
  if (limited) return limited;

  const { identifier } = await params;

  if (!identifier || identifier.length < 2) {
    return NextResponse.json(
      { error: "Identifier must be at least 2 characters" },
      { status: 400, headers: CORS_HEADERS },
    );
  }

  const entity = await resolveEntity(decodeURIComponent(identifier));

  if (!entity) {
    return NextResponse.json(
      { error: "Entity not found" },
      { status: 404, headers: CORS_HEADERS },
    );
  }

  // Get rank
  const supabase = createServerClient();
  const { data: rankData } = await supabase.rpc("get_entity_rank", {
    p_total_public_funds: entity.total_public_funds || entity.total_amount,
  });

  const rankRow = Array.isArray(rankData) && rankData.length > 0 ? rankData[0] : rankData;

  const totalFunds = entity.total_public_funds || entity.total_amount || 0;

  const result = {
    name: entity.name,
    cif: entity.cif,
    slug: entity.slug,
    beneficiary_type: entity.beneficiary_type,
    org_type: entity.org_type,
    municipality: entity.municipality,
    comarca: entity.comarca,
    vegueria: entity.vegueria,
    total_amount: entity.total_amount,
    total_grants: entity.total_grants,
    first_grant_year: entity.first_grant_year,
    last_grant_year: entity.last_grant_year,
    total_contracts: entity.total_contracts,
    total_contract_amount: entity.total_contract_amount,
    sole_source_pct: entity.sole_source_pct,
    fragmentation_risk: entity.fragmentation_risk,
    total_public_funds: totalFunds,
    menjometre_score: entity.menjometre_score,
    score_volume: entity.score_volume,
    score_frequency: entity.score_frequency,
    score_concentration: entity.score_concentration,
    score_recurrence: entity.score_recurrence,
    score_dominance: entity.score_dominance,
    score_accountability: entity.score_accountability,
    rank: rankRow?.rank ?? null,
    percentile: rankRow?.percentile ?? null,
    is_premsa: entity.is_premsa,
    is_tercer_sector: entity.is_tercer_sector,
    is_person: entity.is_person,
    is_partit_sindicat: entity.is_partit_sindicat,
    is_public_admin: entity.is_public_admin,
    website: entity.website,
    org_description: entity.org_description,
    contract_risk_score: entity.contract_risk_score,
    grant_dependency_pct: entity.grant_dependency_pct,
    registration_date: entity.registration_date,
    has_borme_data: entity.has_borme_data,
    files_accounts: entity.files_accounts,
    latest_account_year: entity.latest_account_year,
    total_convenis: entity.total_convenis,
    total_conveni_amount: entity.total_conveni_amount,
    exec_compensation_total: entity.exec_compensation_total,
    first_contract_year: entity.first_contract_year,
    last_contract_year: entity.last_contract_year,
    equivalencies: computeEquivalencies(totalFunds),
    url: `https://menjometre.cat/entitat/${entity.slug.toLowerCase()}`,
  };

  return NextResponse.json(result, { headers: CORS_HEADERS });
}
