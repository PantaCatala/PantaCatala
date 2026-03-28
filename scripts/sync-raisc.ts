/**
 * Menjometre RAISC Data Sync Script
 *
 * Imports RAISC (Registre d'Ajuts i Subvencions de Catalunya) from the
 * public SODA API (s9xt-n979) into Supabase.
 *
 * ~19.5M records with CIF, geographic data, purpose hierarchy, and admin level.
 *
 * Usage:
 *   npx tsx scripts/sync-raisc.ts --full [--skip-aggregation]
 *   npx tsx scripts/sync-raisc.ts --resume [--skip-aggregation]
 *   npx tsx scripts/sync-raisc.ts --dry-run
 */

import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import {
  type RaiscRow,
  mapToEntity,
  mapToGrant,
  loadTerritorialMapping,
  upsertEntitiesBatch,
  insertGrantsBatch,
} from "./lib/raisc-helpers";
import { fetchRaiscBatch, fetchRaiscCount } from "../src/lib/soda/raisc-client";

config({ path: ".env.local" });

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

// ============================================================
// Constants
// ============================================================

const SODA_BATCH_SIZE = 50_000;
const DB_BATCH_SIZE = 10_000;

// ============================================================
// Sync log
// ============================================================

async function createSyncLog() {
  const { data, error } = await supabase
    .from("data_sync_log")
    .insert({
      status: "running",
      data_source: "raisc_concessions",
      error_message: "source:soda",
    })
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

async function getLastOffset(): Promise<number> {
  const { data } = await supabase
    .from("data_sync_log")
    .select("last_offset")
    .eq("data_source", "raisc_concessions")
    .like("error_message", "source:soda%")
    .eq("status", "completed")
    .order("completed_at", { ascending: false })
    .limit(1)
    .single();

  return data?.last_offset || 0;
}

// ============================================================
// Main sync
// ============================================================

async function main() {
  const args = process.argv.slice(2);
  const isDryRun = args.includes("--dry-run");
  const isResume = args.includes("--resume");
  const skipAggregation = args.includes("--skip-aggregation");

  console.log("=== Menjometre RAISC Data Sync (SODA API) ===");
  console.log(`Source: analisi.transparenciacatalunya.cat/resource/s9xt-n979`);
  console.log(`Mode: ${isDryRun ? "dry-run" : isResume ? "resume" : "full"}`);

  // Get total count
  const totalRecords = await fetchRaiscCount();
  console.log(`Total SODA records: ${totalRecords.toLocaleString()}\n`);

  await loadTerritorialMapping(supabase);

  let startOffset = 0;
  if (isResume) {
    startOffset = await getLastOffset();
    if (startOffset > 0) {
      console.log(`Resuming from offset ${startOffset.toLocaleString()}`);
    }
  }

  const syncId = isDryRun ? null : await createSyncLog();

  let totalRead = 0;
  let totalProcessed = 0;
  let totalSkipped = 0;
  let offset = startOffset;

  while (true) {
    // Fetch batch from SODA
    const records = await fetchRaiscBatch(offset, SODA_BATCH_SIZE);
    if (!records || records.length === 0) break;

    totalRead += records.length;

    if (isDryRun && totalRead > 10) {
      console.log("\nDry run: showing first 3 records:");
      for (const r of records.slice(0, 3)) {
        console.log(`  clau=${r.clau} dept=${r.departament_o_entitat_local_d_adscripci_} cif=${r.cif_beneficiari} amount=${r.import_subvenci_pr_stec_ajut}`);
      }
      break;
    }

    // Process in DB-sized sub-batches
    for (let i = 0; i < records.length; i += DB_BATCH_SIZE) {
      const subBatch = records.slice(i, i + DB_BATCH_SIZE);

      // Map to entities and grants
      const entityMap = new Map<string, ReturnType<typeof mapToEntity>>();
      const grants: NonNullable<ReturnType<typeof mapToGrant>>[] = [];

      // Two maps: CIF→entity (authoritative) and slug→CIF (cross-ref)
      const cifToEntity = new Map<string, ReturnType<typeof mapToEntity>>();
      const slugToCif = new Map<string, string>();

      for (const record of subBatch) {
        const row = record as unknown as RaiscRow;
        const entity = mapToEntity(row);

        if (entity.cif) {
          // CIF-first: CIF is the authoritative identity
          const existing = cifToEntity.get(entity.cif);
          if (!existing) {
            cifToEntity.set(entity.cif, entity);
            slugToCif.set(entity.slug, entity.cif);
          } else {
            // Enrich existing CIF entity with missing data
            if (entity.comarca && !existing.comarca) {
              existing.comarca = entity.comarca;
              existing.comarca_code = entity.comarca_code;
              existing.province_code = entity.province_code;
            }
          }
        } else {
          // No CIF: only add if slug isn't already claimed by a CIF entity
          const claimedCif = slugToCif.get(entity.slug);
          if (claimedCif) {
            // Slug already belongs to a CIF entity — enrich it instead
            const cifEntity = cifToEntity.get(claimedCif)!;
            if (entity.comarca && !cifEntity.comarca) {
              cifEntity.comarca = entity.comarca;
              cifEntity.comarca_code = entity.comarca_code;
              cifEntity.province_code = entity.province_code;
            }
          } else if (!entityMap.has(entity.slug)) {
            entityMap.set(entity.slug, entity);
          }
        }
      }

      // Merge CIF entities into entityMap (CIF key, not slug key)
      cifToEntity.forEach((entity, cif) => {
        entityMap.set(cif, entity);
        // Remove any no-CIF entity with same slug (CIF wins)
        if (entityMap.has(entity.slug) && entityMap.get(entity.slug) !== entity) {
          entityMap.delete(entity.slug);
        }
      });

      for (const record of subBatch) {
        const row = record as unknown as RaiscRow;
        const entity = mapToEntity(row);

        // Resolve canonical slug: CIF-first, then slug
        const entityKey = entity.cif
          ? entity.cif
          : (slugToCif.get(entity.slug) || entity.slug);
        const canonicalSlug = entityMap.get(entityKey)?.slug || entity.slug;
        const grant = mapToGrant(row, canonicalSlug);
        if (grant) {
          grants.push(grant);
        } else {
          totalSkipped++;
        }
      }

      // Upsert entities, then grants
      await upsertEntitiesBatch(supabase, entityMap);
      const { processed, skipped } = await insertGrantsBatch(supabase, grants);
      totalProcessed += processed;
      totalSkipped += skipped;
    }

    offset += records.length;

    console.log(
      `  Offset ${offset.toLocaleString()}/${totalRecords.toLocaleString()} | processed: ${totalProcessed.toLocaleString()} | skipped: ${totalSkipped.toLocaleString()}`
    );

    // Checkpoint
    if (syncId) {
      await updateSyncLog(syncId, {
        records_fetched: totalRead,
        records_processed: totalProcessed,
        records_skipped: totalSkipped,
        last_offset: offset,
      });
    }

    if (records.length < SODA_BATCH_SIZE) break;
  }

  // Complete
  if (syncId) {
    await updateSyncLog(syncId, {
      status: "completed",
      completed_at: new Date().toISOString(),
      records_fetched: totalRead,
      records_processed: totalProcessed,
      records_skipped: totalSkipped,
      last_offset: offset,
    });
  }

  console.log("\n=== Summary ===");
  console.log(`Read: ${totalRead.toLocaleString()}`);
  console.log(`Processed: ${totalProcessed.toLocaleString()}`);
  console.log(`Skipped: ${totalSkipped.toLocaleString()}`);

  if (!isDryRun && !skipAggregation) {
    console.log("\nNote: Run 'npx tsx scripts/aggregate-stats.ts' to update entity totals.");
  }

  console.log("\nDone.");
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
