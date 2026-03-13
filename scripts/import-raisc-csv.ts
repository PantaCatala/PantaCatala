/**
 * Import RAISC Convocatòries CSV into Supabase
 *
 * This imports the full RAISC dataset exported as CSV from the portal.
 * The data is at the convocatòria (grant call) level, with granting entities
 * (departments/agencies) and their budgets.
 *
 * Usage: npx tsx scripts/import-raisc-csv.ts
 */

import { createClient } from "@supabase/supabase-js";
import { createReadStream } from "fs";
import { parse } from "csv-parse";
import { config } from "dotenv";

config({ path: ".env.local" });

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const CSV_PATH =
  "docs/Convocatòries_del_RAISC_(Registre_de_subvencions_i_ajuts_de_Catalunya)_20260310.csv";

interface RaiscRow {
  "Codi RAISC": string;
  "Codi BDNS": string;
  "Entitat, OO.AA. o Departament convocant codi": string;
  "Entitat, OO.AA. o Departament convocant": string;
  "Tipus de convocatòria": string;
  "Any de la convocatòria": string;
  "Títol convocatòria català": string;
  "Subfinalitat": string;
  "Finalitat RAIS": string;
  "Finalitat pública": string;
  "Tipus de beneficiaris": string;
  "Import finançament sector públic": string;
  "Import finançament UE": string;
  "Import total convocatòria": string;
  "Departament o Entitat Local d'adscripció": string;
  "Administració": string;
  "Sector econòmic afectat per la subvenció": string;
  "Origen del finançament": string;
  "Publicitat de les concessions": string;
  "Objecte de la convocatòria": string;
  "Tipus d'instrument d'ajut / subvenció": string;
  "Regió d'aplicació": string;
}

function slugify(name: string): string {
  return name
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function parseAmount(val: string): number {
  if (!val || val.trim() === "") return 0;
  // Handle European number format (comma as decimal, period as thousand)
  const cleaned = val.replace(/\./g, "").replace(",", ".");
  const num = parseFloat(cleaned);
  return isNaN(num) ? 0 : num;
}

async function main() {
  console.log("=== RAISC CSV Import ===");
  console.log(`File: ${CSV_PATH}`);

  // Create sync log
  const { data: syncLog } = await supabase
    .from("data_sync_log")
    .insert({ status: "running" })
    .select("id")
    .single();

  const syncId = syncLog?.id;

  // Parse CSV
  const rows: RaiscRow[] = [];
  const parser = createReadStream(CSV_PATH).pipe(
    parse({
      columns: true,
      skip_empty_lines: true,
      bom: true,
    })
  );

  for await (const row of parser) {
    rows.push(row as RaiscRow);
  }

  console.log(`Parsed ${rows.length.toLocaleString()} rows`);

  // Build entity map (granting entities = departments/agencies)
  const entityMap = new Map<
    string,
    {
      slug: string;
      name: string;
      department: string;
      administration: string;
      grants: typeof rows;
    }
  >();

  for (const row of rows) {
    const name = row["Entitat, OO.AA. o Departament convocant"];
    if (!name) continue;

    const slug = slugify(name);
    if (!entityMap.has(slug)) {
      entityMap.set(slug, {
        slug,
        name,
        department:
          row["Departament o Entitat Local d'adscripció"] || "",
        administration: row["Administració"] || "",
        grants: [],
      });
    }
    entityMap.get(slug)!.grants.push(row);
  }

  console.log(`Found ${entityMap.size} unique granting entities`);

  // Upsert entities
  const entities = Array.from(entityMap.values());
  let entityCount = 0;

  for (let i = 0; i < entities.length; i += 200) {
    const chunk = entities.slice(i, i + 200);
    const { error } = await supabase.from("entities").upsert(
      chunk.map((e) => ({
        slug: e.slug,
        name: e.name,
        beneficiary_type: e.administration, // "Autonòmica", "Local", etc.
        category_level_0: e.department,
      })),
      { onConflict: "slug" }
    );
    if (error) {
      console.error(`Entity upsert error (${i}):`, error.message);
    } else {
      entityCount += chunk.length;
    }
  }

  console.log(`Upserted ${entityCount} entities`);

  // Get entity ID mapping
  const { data: entityRows } = await supabase
    .from("entities")
    .select("id, slug");
  const slugToId = new Map(
    (entityRows ?? []).map((e) => [e.slug, e.id])
  );

  // Insert grants (convocatòries as individual grant records)
  let grantCount = 0;
  let skipped = 0;
  const grantBatch: Array<Record<string, unknown>> = [];

  for (const row of rows) {
    const entityName = row["Entitat, OO.AA. o Departament convocant"];
    if (!entityName) {
      skipped++;
      continue;
    }

    const entitySlug = slugify(entityName);
    const amount = parseAmount(row["Import total convocatòria"]);

    if (amount <= 0) {
      skipped++;
      continue;
    }

    grantBatch.push({
      entity_id: slugToId.get(entitySlug) || null,
      entity_slug: entitySlug,
      cif: null,
      amount,
      department:
        row["Departament o Entitat Local d'adscripció"] ||
        entityName,
      sub_purpose: row["Subfinalitat"] || null,
      purpose: row["Finalitat RAIS"] || null,
      grant_year: row["Any de la convocatòria"]
        ? parseInt(row["Any de la convocatòria"], 10) || null
        : null,
      grant_date: null,
      bdns_code: row["Codi BDNS"] || null,
      convocatoria: row["Títol convocatòria català"] || null,
      source_dataset: "raisc_convocatories",
    });
  }

  console.log(`Prepared ${grantBatch.length.toLocaleString()} grants (skipped: ${skipped})`);

  // Deduplicate by bdns_code + entity_slug + amount + department
  const seen = new Set<string>();
  const uniqueGrants = grantBatch.filter((g) => {
    const bdns = g.bdns_code as string;
    if (!bdns) return true;
    const key = `${g.entity_slug}|${bdns}|${g.amount}|${g.department}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  console.log(`After dedup: ${uniqueGrants.length.toLocaleString()} unique grants`);

  // Insert in chunks
  for (let i = 0; i < uniqueGrants.length; i += 1000) {
    const chunk = uniqueGrants.slice(i, i + 1000);
    const { error } = await supabase.from("grants").insert(chunk);
    if (error) {
      // Try one-by-one for duplicates
      if (error.message.includes("duplicate key")) {
        let chunkOk = 0;
        for (const g of chunk) {
          const { error: sErr } = await supabase.from("grants").insert(g);
          if (!sErr) chunkOk++;
        }
        grantCount += chunkOk;
      } else {
        console.error(`Grant insert error (${i}):`, error.message);
      }
    } else {
      grantCount += chunk.length;
    }

    if ((i + 1000) % 10000 === 0) {
      console.log(`  Inserted ${grantCount.toLocaleString()} grants...`);
    }
  }

  console.log(`Inserted ${grantCount.toLocaleString()} grants total`);

  // Aggregate entity stats
  console.log("\n=== Aggregating entity stats ===");
  const allEntities = await supabase.from("entities").select("id, slug");

  let aggregated = 0;
  for (const entity of allEntities.data ?? []) {
    const { data: grantStats } = await supabase
      .from("grants")
      .select("amount, grant_year, department, purpose")
      .eq("entity_slug", entity.slug);

    if (!grantStats || grantStats.length === 0) continue;

    const totalAmount = grantStats.reduce(
      (sum, g) => sum + Number(g.amount),
      0
    );
    const years = grantStats
      .map((g) => g.grant_year)
      .filter((y): y is number => y !== null);
    const uniqueYears = [...new Set(years)];

    await supabase
      .from("entities")
      .update({
        total_amount: totalAmount,
        total_grants: grantStats.length,
        first_grant_year:
          uniqueYears.length > 0 ? Math.min(...uniqueYears) : null,
        last_grant_year:
          uniqueYears.length > 0 ? Math.max(...uniqueYears) : null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", entity.id);

    // Yearly stats
    for (const year of uniqueYears) {
      const yearGrants = grantStats.filter((g) => g.grant_year === year);
      const yearAmount = yearGrants.reduce(
        (sum, g) => sum + Number(g.amount),
        0
      );
      const depts = [...new Set(yearGrants.map((g) => g.department))];
      const purposes = [
        ...new Set(
          yearGrants
            .map((g) => g.purpose)
            .filter((p): p is string => !!p)
        ),
      ];

      await supabase.from("entity_yearly_stats").upsert(
        {
          entity_id: entity.id,
          year,
          total_amount: yearAmount,
          grant_count: yearGrants.length,
          departments: depts,
          purposes,
        },
        { onConflict: "entity_id,year" }
      );
    }

    aggregated++;
    if (aggregated % 50 === 0) {
      console.log(`  Aggregated ${aggregated} entities...`);
    }
  }

  console.log(`  Done: aggregated ${aggregated} entities`);

  // Update sync log
  if (syncId) {
    await supabase.from("data_sync_log").update({
      status: "completed",
      completed_at: new Date().toISOString(),
      records_fetched: rows.length,
      records_processed: grantCount,
      records_skipped: skipped,
    }).eq("id", syncId);
  }

  console.log("\n=== Import Complete ===");
  console.log(`Rows parsed: ${rows.length.toLocaleString()}`);
  console.log(`Entities created: ${entityCount}`);
  console.log(`Grants inserted: ${grantCount.toLocaleString()}`);
  console.log(`Skipped: ${skipped}`);
}

main().catch(console.error);
