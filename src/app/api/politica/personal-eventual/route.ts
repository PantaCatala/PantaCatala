import { createServerClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const yearParam = searchParams.get("year");

  let filterYear: number | null = null;
  if (yearParam !== null) {
    filterYear = parseInt(yearParam, 10);
    if (isNaN(filterYear) || filterYear < 2000 || filterYear > 2035) {
      return NextResponse.json({ error: "Invalid year" }, { status: 400 });
    }
  }

  const supabase = createServerClient();
  const { data, error } = await supabase.rpc("get_personal_eventual_by_dept", {
    p_year: filterYear,
  });

  if (error) {
    console.error("get_personal_eventual_by_dept error:", error);
    return NextResponse.json({ data: [] }, { status: 500 });
  }

  return NextResponse.json(data ?? []);
}
