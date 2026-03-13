import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import { createReadStream } from "fs";
import { parse } from "csv-parse";
import path from "path";

config({ path: ".env.local" });

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

function slugify(name: string): string {
  return name
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

async function test() {
  // Read first 3 rows
  const rows: any[] = [];
  const filePath = path.join(process.cwd(), "Grants_Database_Cat/concessions_2026.csv");

  const parser = createReadStream(filePath, { encoding: "utf-8" }).pipe(
    parse({ columns: true, skip_empty_lines: true, trim: true })
  );

  for await (const row of parser) {
    rows.push(row);
    if (rows.length >= 3) break;
  }

  const row = rows[0];
  console.log("=== CSV Row 1 ===");
  console.log("clau:", JSON.stringify(row.clau));
  console.log("amount:", JSON.stringify(row.import_subvenci_pr_stec_ajut));
  console.log("cif:", JSON.stringify(row.cif_beneficiari));
  console.log("name:", JSON.stringify(row.ra_social_del_beneficiari));
  console.log("date:", JSON.stringify(row.data_concessi));

  const slug = slugify(row.ra_social_del_beneficiari);
  console.log("slug:", slug);

  // Create entity
  const { error: entErr } = await supabase.from("entities").upsert(
    { slug, name: row.ra_social_del_beneficiari },
    { onConflict: "slug" }
  );
  console.log("\nEntity upsert:", entErr ? entErr.message : "OK");

  // Look up entity_id
  const { data: entData } = await supabase.from("entities").select("id").eq("slug", slug).single();
  console.log("Entity ID:", entData?.id);

  // Insert grant
  const grant = {
    entity_slug: slug,
    entity_id: entData?.id || null,
    amount: parseFloat(row.import_subvenci_pr_stec_ajut) || 0,
    department: row.departament_o_entitat_local_d_adscripci_ || "Test",
    source_dataset: "raisc_concessions",
    raisc_clau: row.clau || null,
    raisc_code: row.codi_raisc || null,
    cif: row.cif_beneficiari === "Benef. no publicable" ? null : row.cif_beneficiari,
    purpose: row.finalitat_rais || null,
    sub_purpose: row.subfinalitat || null,
    grant_year: 2026,
    beneficiary_type_code: row.tipus_de_beneficiaris_codi || null,
    instrument_type: row.tipus_d_instument_d_ajut || null,
    finalitat_rais: row.finalitat_rais || null,
    finalitat_publica: row.finalitat_p_blica || null,
    administracio: row.administraci_ || null,
  };

  console.log("\nGrant object:", JSON.stringify(grant, null, 2));

  const { error: grantErr, data: grantData } = await supabase.from("grants").insert(grant).select("id");
  console.log("\nGrant insert:", grantErr ? `ERROR: ${grantErr.message} | code: ${grantErr.code} | details: ${grantErr.details} | hint: ${grantErr.hint}` : `OK, id=${grantData?.[0]?.id}`);
}

test().catch(console.error);
