/**
 * Menjometre Data Sync Script
 *
 * Fetches grant records from the public MRR Concessions dataset (5ecc-5xv6)
 * via Socrata SODA API and loads them into the local Supabase Postgres database.
 *
 * Note: The original RAISC dataset (s9xt-n979) requires GICAR auth (Generalitat staff only).
 * This script uses the publicly accessible MRR concessions dataset instead.
 *
 * Usage: npx tsx scripts/sync-data.ts [--full | --resume]
 *   --full    Force a full re-sync from offset 0
 *   --resume  Resume from last checkpoint (default)
 */

import { createClient } from "@supabase/supabase-js";
import { fetchBatch, fetchCount, DEFAULT_BATCH_SIZE } from "../src/lib/soda/client";
import type { SodaRecord } from "../src/types";

// Load env
import { config } from "dotenv";
config({ path: ".env.local" });

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

// ============================================================
// Helpers
// ============================================================

/** Normalize entity name to a stable slug for deduplication */
function slugify(name: string): string {
  return name
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // strip diacritics
    // Normalize corporate suffixes before slug generation
    .replace(/\bS\.\s*A\.\s*U\b\.?/g, "SAU")
    .replace(/\bS\.\s*A\b\.?/g, "SA")
    .replace(/\bS\.\s*L\.\s*U\b\.?/g, "SLU")
    .replace(/\bS\.\s*L\b\.?/g, "SL")
    .replace(/\bS\.\s*C\.\s*C\.\s*L\b\.?/g, "SCCL")
    .replace(/\bS\.\s*C\.\s*P\b\.?/g, "SCP")
    .replace(/\bS\.\s*C\b\.?/g, "SC")
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function mapSodaToGrant(record: SodaRecord, entitySlug: string) {
  const amount = parseFloat(record.total_ajuts);
  if (isNaN(amount) || amount <= 0) return null;

  return {
    entity_slug: entitySlug,
    cif: null, // not available in public dataset
    amount,
    department: record.rgan_convocant || "Desconegut",
    sub_purpose: record.mbit_sectorial || null,
    purpose: record.tipologia_de_convocat_ries || null,
    grant_year: record.any ? parseInt(record.any, 10) || null : null,
    grant_date: null, // not available in this dataset
    bdns_code: record.codi_bdns || null,
    convocatoria: null,
    source_dataset: "mrr_concessions",
  };
}

function mapSodaToEntity(record: SodaRecord) {
  const name = record.entitat_benefici_ria;
  const slug = slugify(name);

  return {
    slug,
    name,
    beneficiary_type: record.categoria_nivell_0 || null,
    municipality: record.municipi || null,
    comarca: record.comarca || null,
    vegueria: record.vegueria || null,
    category_level_0: record.categoria_nivell_0 || null,
    category_level_1: record.categoria_nivell_1 || null,
    category_level_2: record.categoria_nivell_2 || null,
  };
}

// ============================================================
// Sync Logic
// ============================================================

async function createSyncLog() {
  const { data, error } = await supabase
    .from("data_sync_log")
    .insert({ status: "running" })
    .select("id")
    .single();

  if (error) throw new Error(`Failed to create sync log: ${error.message}`);
  return data.id;
}

async function updateSyncLog(
  id: string,
  updates: {
    records_fetched?: number;
    records_processed?: number;
    records_skipped?: number;
    last_offset?: number;
    status?: string;
    error_message?: string;
    completed_at?: string;
  }
) {
  await supabase.from("data_sync_log").update(updates).eq("id", id);
}

async function upsertEntities(records: SodaRecord[]) {
  const entityMap = new Map<
    string,
    ReturnType<typeof mapSodaToEntity>
  >();

  for (const record of records) {
    const entity = mapSodaToEntity(record);
    // Keep the latest name for each slug
    if (!entityMap.has(entity.slug)) {
      entityMap.set(entity.slug, entity);
    }
  }

  const entities = Array.from(entityMap.values());

  // Upsert in chunks of 500
  for (let i = 0; i < entities.length; i += 500) {
    const chunk = entities.slice(i, i + 500);
    const { error } = await supabase.from("entities").upsert(
      chunk.map((e) => ({
        slug: e.slug,
        name: e.name,
        beneficiary_type: e.beneficiary_type,
        municipality: e.municipality,
        comarca: e.comarca,
        vegueria: e.vegueria,
        category_level_0: e.category_level_0,
        category_level_1: e.category_level_1,
        category_level_2: e.category_level_2,
      })),
      { onConflict: "slug" }
    );
    if (error) {
      console.error(`Entity upsert error (chunk ${i}):`, error.message);
    }
  }

  return entities.length;
}

async function insertGrants(records: SodaRecord[]) {
  // Build entity slug → id mapping
  const slugs = [...new Set(records.map((r) => slugify(r.entitat_benefici_ria)))];

  // Fetch entity IDs in chunks (Supabase IN clause limit)
  const slugToId = new Map<string, string>();
  for (let i = 0; i < slugs.length; i += 200) {
    const chunk = slugs.slice(i, i + 200);
    const { data: entityRows } = await supabase
      .from("entities")
      .select("id, slug")
      .in("slug", chunk);

    for (const e of entityRows ?? []) {
      slugToId.set(e.slug, e.id);
    }
  }

  const grants = records
    .map((r) => {
      const entitySlug = slugify(r.entitat_benefici_ria);
      return mapSodaToGrant(r, entitySlug);
    })
    .filter((g): g is NonNullable<typeof g> => g !== null)
    .map((g) => ({
      ...g,
      entity_id: slugToId.get(g.entity_slug) || null,
    }));

  let processed = 0;
  let skipped = 0;

  // Deduplicate grants in memory before inserting
  // Key: entity_slug|bdns_code|amount|department
  const seen = new Set<string>();
  const uniqueGrants = grants.filter((g) => {
    if (!g.bdns_code) return true; // no dedup key, always insert
    const key = `${g.entity_slug}|${g.bdns_code}|${g.amount}|${g.department}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  console.log(`  Deduped: ${grants.length} → ${uniqueGrants.length} grants`);

  // Insert in chunks of 1000, ignoring DB-level duplicates
  for (let i = 0; i < uniqueGrants.length; i += 1000) {
    const chunk = uniqueGrants.slice(i, i + 1000);
    const { error } = await supabase
      .from("grants")
      .insert(chunk);

    if (error) {
      // If batch fails due to duplicates, insert one-by-one
      if (error.message.includes("duplicate key")) {
        let chunkProcessed = 0;
        for (const grant of chunk) {
          const { error: singleErr } = await supabase
            .from("grants")
            .insert(grant);
          if (singleErr) {
            skipped++;
          } else {
            chunkProcessed++;
          }
        }
        processed += chunkProcessed;
      } else {
        console.error(`Grant insert error (chunk ${i}):`, error.message);
        skipped += chunk.length;
      }
      continue;
    }
    processed += chunk.length;
  }

  return { processed, skipped };
}

async function aggregateEntityStats() {
  console.log("  Aggregating entity stats...");

  // Get all entities with their slugs
  const { data: entities } = await supabase
    .from("entities")
    .select("id, slug");

  if (!entities) return;

  let count = 0;
  for (const entity of entities) {
    // Get grant stats for this entity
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
        first_grant_year: uniqueYears.length > 0 ? Math.min(...uniqueYears) : null,
        last_grant_year: uniqueYears.length > 0 ? Math.max(...uniqueYears) : null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", entity.id);

    // Update yearly stats
    for (const year of uniqueYears) {
      const yearGrants = grantStats.filter((g) => g.grant_year === year);
      const yearAmount = yearGrants.reduce(
        (sum, g) => sum + Number(g.amount),
        0
      );
      const depts = [...new Set(yearGrants.map((g) => g.department))];
      const purposes = [
        ...new Set(
          yearGrants.map((g) => g.purpose).filter((p): p is string => !!p)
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

    count++;
    if (count % 100 === 0) {
      console.log(`  Aggregated ${count}/${entities.length} entities...`);
    }
  }
  console.log(`  Done: aggregated ${count} entities with grants`);
}

// ============================================================
// Main
// ============================================================

async function main() {
  const args = process.argv.slice(2);
  const isResume = args.includes("--resume");

  console.log("=== Menjometre Data Sync ===");
  console.log(`Dataset: MRR Concessions (5ecc-5xv6)`);
  console.log(`Mode: ${isResume ? "resume" : "full"}`);

  // Create sync log
  const syncId = await createSyncLog();
  console.log(`Sync ID: ${syncId}`);

  try {
    // Get total count
    const totalCount = await fetchCount();
    console.log(`Total filtered records in SODA: ${totalCount.toLocaleString()}`);

    let offset = 0;
    let totalFetched = 0;
    let totalProcessed = 0;
    let totalSkipped = 0;
    let batchNum = 0;

    while (true) {
      batchNum++;
      console.log(
        `\nBatch ${batchNum}: fetching offset ${offset.toLocaleString()}...`
      );

      const records = await fetchBatch(offset, DEFAULT_BATCH_SIZE);

      if (records.length === 0) {
        console.log("No more records. Sync complete.");
        break;
      }

      totalFetched += records.length;
      console.log(`  Fetched ${records.length} records (total: ${totalFetched.toLocaleString()})`);

      // Upsert entities
      const entityCount = await upsertEntities(records);
      console.log(`  Upserted ${entityCount} entities`);

      // Insert grants
      const { processed, skipped } = await insertGrants(records);
      totalProcessed += processed;
      totalSkipped += skipped;
      console.log(`  Inserted ${processed} grants (skipped: ${skipped})`);

      // Update checkpoint
      offset += records.length;
      await updateSyncLog(syncId, {
        records_fetched: totalFetched,
        records_processed: totalProcessed,
        records_skipped: totalSkipped,
        last_offset: offset,
      });

      // If we got fewer than batch size, we're done
      if (records.length < DEFAULT_BATCH_SIZE) {
        console.log("Last batch was partial. Sync complete.");
        break;
      }
    }

    // Aggregate stats
    console.log("\n=== Aggregating entity stats ===");
    await aggregateEntityStats();

    // Mark sync complete
    await updateSyncLog(syncId, {
      status: "completed",
      completed_at: new Date().toISOString(),
      records_fetched: totalFetched,
      records_processed: totalProcessed,
      records_skipped: totalSkipped,
      last_offset: offset,
    });

    console.log("\n=== Sync Summary ===");
    console.log(`Records fetched: ${totalFetched.toLocaleString()}`);
    console.log(`Records processed: ${totalProcessed.toLocaleString()}`);
    console.log(`Records skipped: ${totalSkipped.toLocaleString()}`);
    console.log("Status: COMPLETED");
  } catch (err) {
    console.error("\n=== Sync FAILED ===", err);
    await updateSyncLog(syncId, {
      status: "failed",
      error_message: (err as Error).message,
    });
    process.exit(1);
  }
}

main();
