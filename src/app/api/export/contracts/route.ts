import { NextRequest } from "next/server";
import { createServerClient } from "@/lib/supabase/server";
import { rateLimit, RATE_LIMITS } from "@/lib/rate-limit";

const BATCH_SIZE = 100;
const MAX_ROWS = 5_000;

function csvEscape(val: unknown): string {
  if (val == null) return "";
  let str = String(val);
  if (/^[=+\-@\t\r]/.test(str)) str = "'" + str;
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function GET(request: NextRequest) {
  const limited = rateLimit(request, "export", RATE_LIMITS.export);
  if (limited) return limited;

  const sp = request.nextUrl.searchParams;
  const format = sp.get("format") ?? "json";
  const q = sp.get("q") || null;
  const organ = sp.get("organ") || null;
  const cpv = sp.get("cpv") || null;
  const procedure = sp.get("procedure") || null;
  const contractType = sp.get("type") || null;
  const year = sp.get("year") ? parseInt(sp.get("year")!) : null;
  const minAmount = sp.get("min_amount") ? parseFloat(sp.get("min_amount")!) : null;
  const maxAmount = sp.get("max_amount") ? parseFloat(sp.get("max_amount")!) : null;

  if (year !== null && (isNaN(year) || year < 1900 || year > 2100)) {
    return Response.json({ error: "Invalid year parameter" }, { status: 400 });
  }
  if (minAmount !== null && (isNaN(minAmount) || minAmount < 0)) {
    return Response.json({ error: "Invalid min_amount parameter" }, { status: 400 });
  }
  if (maxAmount !== null && (isNaN(maxAmount) || maxAmount < 0)) {
    return Response.json({ error: "Invalid max_amount parameter" }, { status: 400 });
  }

  const supabase = createServerClient();
  const rows: Record<string, unknown>[] = [];
  let cursorYear: number | null = null;
  let cursorId: string | null = null;

  while (rows.length < MAX_ROWS) {
    const result = await (supabase as any).rpc("search_contracts_records", {
      p_search: q,
      p_organ: organ,
      p_cpv: cpv,
      p_procedure: procedure,
      p_contract_type: contractType,
      p_year: year,
      p_min_amount: minAmount,
      p_max_amount: maxAmount,
      p_cursor_year: cursorYear,
      p_cursor_id: cursorId,
      p_limit: BATCH_SIZE,
    });
    const batchData = result.data as Record<string, unknown>[] | null;
    const error = result.error;

    if (error || !batchData || batchData.length === 0) break;

    rows.push(...batchData);

    if (batchData.length < BATCH_SIZE) break;
    const last = batchData[batchData.length - 1];
    cursorYear = last.contract_year as number;
    cursorId = last.id as string;
  }

  const trimmed = rows.slice(0, MAX_ROWS);
  const date = new Date().toISOString().split("T")[0];

  if (format === "csv") {
    if (trimmed.length === 0) {
      return new Response("No data\n", {
        headers: { "Content-Type": "text/csv; charset=utf-8" },
      });
    }
    const headers = Object.keys(trimmed[0]);
    const csvRows = [
      headers.join(","),
      ...trimmed.map((row) => headers.map((h) => csvEscape(row[h])).join(",")),
    ];
    return new Response(csvRows.join("\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="menjometre_contractes_${date}.csv"`,
      },
    });
  }

  return Response.json(trimmed, {
    headers: {
      "Content-Disposition": `attachment; filename="menjometre_contractes_${date}.json"`,
    },
  });
}
