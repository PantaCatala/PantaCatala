import { NextRequest } from "next/server";
import { createServerClient } from "@/lib/supabase/server";
import { rateLimit, RATE_LIMITS } from "@/lib/rate-limit";

function sanitizeCsvValue(str: string): string {
  if (/^[=+\-@\t\r]/.test(str)) return "'" + str;
  return str;
}

function toCsvRow(headers: string[], row: Record<string, unknown>): string {
  return headers
    .map((h) => {
      const val = row[h];
      if (val == null) return "";
      const str = sanitizeCsvValue(String(val));
      if (str.includes(",") || str.includes('"') || str.includes("\n")) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    })
    .join(",");
}

const MAX_EXPORT_ROWS = 50_000;

export async function GET(request: NextRequest) {
  const limited = rateLimit(request, "export/entity", RATE_LIMITS.export);
  if (limited) return limited;

  const id = request.nextUrl.searchParams.get("id") ?? request.nextUrl.searchParams.get("identifier");
  const type = request.nextUrl.searchParams.get("type") ?? "grants";
  const format = request.nextUrl.searchParams.get("format") ?? "csv";
  const yearStr = request.nextUrl.searchParams.get("year");
  const year = yearStr ? parseInt(yearStr, 10) : null;

  if (!id) {
    return Response.json({ error: "Missing id or identifier parameter" }, { status: 400 });
  }

  if (year !== null && (isNaN(year) || year < 1900 || year > 2100)) {
    return Response.json({ error: "Invalid year parameter" }, { status: 400 });
  }

  const supabase = createServerClient();

  // Look up entity by CIF first, then slug
  let entitySlug: string | null = null;
  let entityCif: string | null = null;
  let entityName: string = id;

  const { data: byCif } = await supabase
    .from("entities")
    .select("slug, name, cif")
    .eq("cif", id)
    .limit(1)
    .single();

  if (byCif) {
    entitySlug = byCif.slug;
    entityName = byCif.name;
    entityCif = byCif.cif;
  } else {
    const { data: bySlug } = await supabase
      .from("entities")
      .select("slug, name, cif")
      .eq("slug", id)
      .limit(1)
      .single();

    if (bySlug) {
      entitySlug = bySlug.slug;
      entityName = bySlug.name;
      entityCif = bySlug.cif;
    }
  }

  if (!entitySlug) {
    return Response.json({ error: "Entity not found" }, { status: 404 });
  }

  if (type === "contracts") {
    return await exportContracts(supabase, entitySlug, entityCif, entityName, format, year);
  }
  if (type === "convenis") {
    return await exportConvenis(supabase, entitySlug, entityName, format, year);
  }
  return await exportGrants(supabase, entitySlug, entityName, format, year);
}

async function exportGrants(
  supabase: ReturnType<typeof createServerClient>,
  entitySlug: string,
  entityName: string,
  format: string,
  year: number | null,
) {
  const allRows: Record<string, unknown>[] = [];
  let lastId = "00000000-0000-0000-0000-000000000000";

  while (true) {
    let q = supabase
      .from("grants")
      .select("id, grant_year, grant_date, amount, department, purpose, bdns_code, source_dataset, convocatoria, instrument_type, regulatory_url_ca, memoria_url")
      .eq("entity_slug", entitySlug)
      .or("superseded.is.null,superseded.eq.false")
      .order("id", { ascending: true })
      .gt("id", lastId)
      .limit(1000);
    if (year) q = q.eq("grant_year", year);
    const { data, error } = await q;

    if (error) {
      return Response.json({ error: "Failed to fetch grants" }, { status: 500 });
    }
    if (!data || data.length === 0) break;

    for (const row of data) {
      allRows.push({
        year: row.grant_year,
        date: row.grant_date,
        amount: row.amount,
        department: row.department,
        purpose: row.purpose,
        bdns_code: row.bdns_code,
        source: row.source_dataset,
        convocatoria: row.convocatoria,
        instrument_type: row.instrument_type,
        regulatory_url: row.regulatory_url_ca,
        memoria_url: row.memoria_url,
      });
    }
    lastId = data[data.length - 1].id;
    if (data.length < 1000 || allRows.length >= MAX_EXPORT_ROWS) break;
  }

  if (allRows.length === 0) {
    return Response.json({ error: "No grants found" }, { status: 404 });
  }

  // Sort by year desc
  allRows.sort((a, b) => ((b.year as number) ?? 0) - ((a.year as number) ?? 0));

  return formatResponse(allRows, entityName, "subvencions", format);
}

async function exportContracts(
  supabase: ReturnType<typeof createServerClient>,
  entitySlug: string,
  entityCif: string | null,
  entityName: string,
  format: string,
  year: number | null,
) {
  const allRows: Record<string, unknown>[] = [];
  let lastId = "00000000-0000-0000-0000-000000000000";

  while (true) {
    let q = supabase
      .from("contracts")
      .select("id, contract_year, contract_date, amount, amount_with_vat, organ, contract_type, procedure_type, num_bidders, description, cpv_code, codi_expedient, publication_url, lot_number")
      .or("superseded.is.null,superseded.eq.false")
      .order("id", { ascending: true })
      .gt("id", lastId)
      .limit(1000);
    if (entityCif) q = q.eq("cif", entityCif);
    else q = q.eq("entity_slug", entitySlug);
    if (year) q = q.eq("contract_year", year);
    const { data, error } = await q;

    if (error) {
      return Response.json({ error: "Failed to fetch contracts" }, { status: 500 });
    }
    if (!data || data.length === 0) break;

    for (const row of data) {
      allRows.push({
        year: row.contract_year,
        date: row.contract_date,
        amount: row.amount,
        amount_with_vat: row.amount_with_vat,
        organ: row.organ,
        contract_type: row.contract_type,
        procedure_type: row.procedure_type,
        num_bidders: row.num_bidders,
        description: row.description,
        cpv_code: row.cpv_code,
        codi_expedient: row.codi_expedient,
        publication_url: row.publication_url,
        lot_number: row.lot_number,
      });
    }
    lastId = data[data.length - 1].id;
    if (data.length < 1000 || allRows.length >= MAX_EXPORT_ROWS) break;
  }

  if (allRows.length === 0) {
    return Response.json({ error: "No contracts found" }, { status: 404 });
  }

  allRows.sort((a, b) => ((b.year as number) ?? 0) - ((a.year as number) ?? 0));

  return formatResponse(allRows, entityName, "contractes", format);
}

async function exportConvenis(
  supabase: ReturnType<typeof createServerClient>,
  entitySlug: string,
  entityName: string,
  format: string,
  year: number | null,
) {
  let q = supabase
    .from("convenis")
    .select("signature_year, signature_date, title, signatory_department, category, amount_total, amount_generalitat, document_url, is_active, expiry_date")
    .eq("entity_slug", entitySlug)
    .order("signature_year", { ascending: false })
    .limit(MAX_EXPORT_ROWS);
  if (year) q = q.eq("signature_year", year);

  const { data, error } = await q;

  if (error) {
    return Response.json({ error: "Failed to fetch convenis" }, { status: 500 });
  }

  if (!data || data.length === 0) {
    return Response.json({ error: "No convenis found" }, { status: 404 });
  }

  const allRows = data.map((row) => ({
    year: row.signature_year,
    date: row.signature_date,
    title: row.title,
    department: row.signatory_department,
    category: row.category,
    amount: row.amount_total,
    amount_generalitat: row.amount_generalitat,
    document_url: row.document_url,
    is_active: row.is_active,
    expiry_date: row.expiry_date,
  }));

  return formatResponse(allRows, entityName, "convenis", format);
}

function formatResponse(
  data: Record<string, unknown>[],
  entityName: string,
  dataType: string,
  format: string
) {
  const safeName = entityName
    .replace(/[^a-zA-Z0-9À-ÿ\s-]/g, "")
    .replace(/\s+/g, "_")
    .substring(0, 60);
  const date = new Date().toISOString().split("T")[0];
  const filename = `${safeName}_${dataType}_${date}`;

  if (format === "json") {
    return Response.json(data, {
      headers: {
        "Content-Disposition": `attachment; filename="${filename}.json"`,
      },
    });
  }

  const headers = Object.keys(data[0]);
  const csvRows = [
    headers.join(","),
    ...data.map((row) => toCsvRow(headers, row)),
  ];

  return new Response(csvRows.join("\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}.csv"`,
    },
  });
}
