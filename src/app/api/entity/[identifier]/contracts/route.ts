import { NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@/lib/supabase/server";

const PAGE_SIZE = 20;

function sanitize(input: string): string {
  return input.replace(/[,.)(\n\r]/g, "").slice(0, 100);
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ identifier: string }> },
) {
  const { identifier } = await params;
  const sp = request.nextUrl.searchParams;

  const cy = sp.get("cy") || "";
  const ct = sp.get("ct") || "";
  const co = sp.get("co") || "";
  const cq = sp.get("cq") || "";
  const cs = sp.get("cs") || "date_desc";
  const cp = Math.max(1, parseInt(sp.get("cp") || "1") || 1);
  const offset = (cp - 1) * PAGE_SIZE;

  const supabase = createServerClient();

  // Resolve entity
  const decodedId = decodeURIComponent(identifier);
  let entity: { id: string; cif: string | null; slug: string } | null = null;

  // Try CIF
  const { data: byCif } = await supabase
    .from("entities")
    .select("id, cif, slug")
    .eq("cif", decodedId.toUpperCase())
    .single();
  if (byCif) entity = byCif as { id: string; cif: string | null; slug: string };

  // Try slug
  if (!entity) {
    const { data: bySlug } = await supabase
      .from("entities")
      .select("id, cif, slug")
      .eq("slug", decodedId)
      .single();
    if (bySlug) entity = bySlug as { id: string; cif: string | null; slug: string };
  }

  if (!entity) {
    return NextResponse.json({ error: "Entity not found" }, { status: 404 });
  }

  const buildQuery = (countOnly: boolean) => {
    let q = countOnly
      ? supabase.from("contracts").select("id", { count: "exact", head: true })
      : supabase.from("contracts").select("*");

    if (entity!.cif) {
      q = q.eq("cif", entity!.cif);
    } else {
      q = q.eq("entity_slug", entity!.slug);
    }
    q = q.not("superseded", "is", true);

    if (cy) q = q.eq("contract_year", parseInt(cy, 10));
    if (ct) q = q.ilike("contract_type", `%${sanitize(ct)}%`);
    if (co) q = q.eq("organ", co);
    if (cq) { const sq = sanitize(cq); q = q.or(`description.ilike.%${sq}%,organ.ilike.%${sq}%`); }

    if (!countOnly) {
      if (cs === "date_asc") q = q.order("contract_date", { ascending: true, nullsFirst: false });
      else if (cs === "amount_desc") q = q.order("amount", { ascending: false });
      else if (cs === "amount_asc") q = q.order("amount", { ascending: true });
      else q = q.order("contract_date", { ascending: false, nullsFirst: false });
      q = q.range(offset, offset + PAGE_SIZE - 1);
    }
    return q;
  };

  const hasFilters = !!(cy || ct || co || cq);
  const [{ count }, { data: contracts }] = await Promise.all([
    hasFilters ? buildQuery(true) : Promise.resolve({ count: null }),
    buildQuery(false),
  ]);

  // For count without filters: return total_contracts from entity (already computed)
  let totalCount = count ?? 0;
  if (!hasFilters) {
    const { data: e } = await supabase
      .from("entities")
      .select("total_contracts")
      .eq("id", entity.id)
      .single();
    totalCount = (e as { total_contracts: number } | null)?.total_contracts ?? 0;
  }

  return NextResponse.json({
    contracts: contracts ?? [],
    count: totalCount,
    page: cp,
    totalPages: Math.ceil(totalCount / PAGE_SIZE),
  });
}
