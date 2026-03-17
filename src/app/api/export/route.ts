import { NextRequest } from "next/server";
import { createServerClient } from "@/lib/supabase/server";
import { rateLimit, RATE_LIMITS } from "@/lib/rate-limit";

const MAX_EXPORT_ROWS = 10_000;

export async function GET(request: NextRequest) {
  const limited = rateLimit(request, "export", RATE_LIMITS.export);
  if (limited) return limited;
  const format = request.nextUrl.searchParams.get("format") ?? "json";
  const type = request.nextUrl.searchParams.get("type");

  const supabase = createServerClient();

  let query;

  if (type === "premsa") {
    query = supabase
      .from("entities")
      .select(
        "slug, cif, name, total_amount, total_grants, premsa_amount, premsa_grant_count, premsa_pct, menjometre_score, municipality, comarca"
      )
      .eq("is_premsa", true)
      .order("premsa_amount", { ascending: false })
      .limit(MAX_EXPORT_ROWS);
  } else {
    query = supabase
      .from("entities")
      .select(
        "slug, cif, name, total_amount, total_grants, menjometre_score, score_volume, score_concentration, score_recurrence, score_dominance, first_grant_year, last_grant_year, beneficiary_type, municipality, comarca, total_contracts, total_contract_amount, sole_source_pct"
      )
      .gt("total_grants", 0)
      .order("menjometre_score", { ascending: false })
      .limit(MAX_EXPORT_ROWS);
  }

  const { data, error } = await query;

  if (error) {
    return Response.json({ error: "Failed to fetch data" }, { status: 500 });
  }

  if (!data || data.length === 0) {
    return Response.json({ error: "No data available" }, { status: 404 });
  }

  if (format === "csv") {
    const headers = Object.keys(data[0]);
    const csvRows = [
      headers.join(","),
      ...data.map((row) =>
        headers
          .map((h) => {
            const val = (row as Record<string, unknown>)[h];
            if (val == null) return "";
            let str = String(val);
            if (/^[=+\-@\t\r]/.test(str)) str = "'" + str;
            if (str.includes(",") || str.includes('"') || str.includes("\n")) {
              return `"${str.replace(/"/g, '""')}"`;
            }
            return str;
          })
          .join(",")
      ),
    ];

    return new Response(csvRows.join("\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${type === "premsa" ? "premsa" : "menjometre"}_export_${new Date().toISOString().split("T")[0]}.csv"`,
      },
    });
  }

  // JSON format
  return Response.json(data, {
    headers: {
      "Content-Disposition": `attachment; filename="${type === "premsa" ? "premsa" : "menjometre"}_export_${new Date().toISOString().split("T")[0]}.json"`,
    },
  });
}
