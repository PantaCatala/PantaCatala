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

  const gy = sp.get("gy") || "";
  const gd = sp.get("gd") || "";
  const gq = sp.get("gq") || "";
  const gs = sp.get("gs") || "year_desc";
  const gp = Math.max(1, parseInt(sp.get("gp") || "1") || 1);
  const offset = (gp - 1) * PAGE_SIZE;

  const supabase = createServerClient();

  // Resolve entity
  const decodedId = decodeURIComponent(identifier);
  let entity: { id: string; cif: string | null; slug: string } | null = null;

  const { data: byCif } = await supabase
    .from("entities")
    .select("id, cif, slug")
    .eq("cif", decodedId.toUpperCase())
    .single();
  if (byCif) entity = byCif as { id: string; cif: string | null; slug: string };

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
      ? supabase.from("grants").select("id", { count: "exact", head: true })
      : supabase.from("grants").select("*");

    q = q.eq("entity_id", entity!.id).eq("is_credit", false).not("superseded", "is", true);

    if (gy) q = q.eq("grant_year", parseInt(gy, 10));
    if (gd) q = q.eq("department", gd);
    if (gq) { const sq = sanitize(gq); q = q.or(`department.ilike.%${sq}%,purpose.ilike.%${sq}%`); }

    if (!countOnly) {
      if (gs === "year_asc") q = q.order("grant_year", { ascending: true, nullsFirst: false });
      else if (gs === "amount_desc") q = q.order("amount", { ascending: false });
      else if (gs === "amount_asc") q = q.order("amount", { ascending: true });
      else q = q.order("grant_year", { ascending: false, nullsFirst: false });
      q = q.range(offset, offset + PAGE_SIZE - 1);
    }
    return q;
  };

  const hasFilters = !!(gy || gd || gq);
  const [{ count }, { data: grants }] = await Promise.all([
    hasFilters ? buildQuery(true) : Promise.resolve({ count: null }),
    buildQuery(false),
  ]);

  let totalCount = count ?? 0;
  if (!hasFilters) {
    const { data: e } = await supabase
      .from("entities")
      .select("total_grants")
      .eq("id", entity.id)
      .single();
    totalCount = (e as { total_grants: number } | null)?.total_grants ?? 0;
  }

  return NextResponse.json({
    grants: grants ?? [],
    count: totalCount,
    page: gp,
    totalPages: Math.ceil(totalCount / PAGE_SIZE),
  });
}
