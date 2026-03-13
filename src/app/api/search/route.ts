import { NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get("q")?.trim() ?? "";

  if (q.length < 2) {
    return NextResponse.json([]);
  }

  const supabase = createServerClient();

  // CIF search
  if (/^[A-Z]\d{2,7}[A-Z0-9]?$/i.test(q)) {
    const { data } = await supabase
      .from("entities")
      .select("slug, name, cif, total_amount, municipality")
      .ilike("cif", `${q.toUpperCase()}%`)
      .gt("total_amount", 0)
      .order("total_amount", { ascending: false })
      .limit(8);

    return NextResponse.json(
      (data ?? []).map((e) => ({
        identifier: e.cif || e.slug,
        name: e.name,
        cif: e.cif,
        total_amount: e.total_amount,
        municipality: e.municipality,
      }))
    );
  }

  // Name search — use ilike for substring matching
  const { data } = await supabase
    .from("entities")
    .select("slug, name, cif, total_amount, municipality")
    .ilike("name", `%${q}%`)
    .gt("total_amount", 0)
    .order("total_amount", { ascending: false })
    .limit(8);

  return NextResponse.json(
    (data ?? []).map((e) => ({
      identifier: e.cif || e.slug,
      name: e.name,
      cif: e.cif,
      total_amount: e.total_amount,
      municipality: e.municipality,
    }))
  );
}
