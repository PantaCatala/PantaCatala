/**
 * Targeted backfill for RAISC SODA batches that failed during initial import.
 * Fetches only the specific offset ranges that had network errors.
 * Uses the same upsert logic — safe to run multiple times.
 *
 * Usage: npx tsx scripts/backfill-raisc-gaps.ts
 */

import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import {
  fetchRaiscBatch,
  type RaiscSodaRecord,
} from "../src/lib/soda/raisc-client";
import {
  loadTerritorialMapping,
  upsertEntitiesBatch,
  insertGrantsBatch,
  withRetry,
  mapToEntity,
  mapToGrant,
  isNonPublishable,
  type MappedEntity,
  type MappedGrant,
} from "./lib/raisc-helpers";

config({ path: ".env.local" });

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

// Remaining failed offsets from backfill round 2 (429 rate limit + network errors)
const FAILED_OFFSETS = [
  12400000, 12450000,
  19450000, 19500000,
];

const BATCH_SIZE = 50_000;

function sodaToRaiscRow(rec: RaiscSodaRecord) {
  return {
    clau: rec.clau,
    ra_social_del_beneficiari: rec.ra_social_del_beneficiari,
    cif_beneficiari: rec.cif_beneficiari,
    import_subvenci_pr_stec_ajut: rec.import_subvenci_pr_stec_ajut,
    data_concessi: rec.data_concessi,
    organ_concedent: rec.organ_concedent,
    codi_territorial: rec.codi_territorial,
    codi_bdns: rec.codi_bdns,
    finalitat: rec.finalitat,
    finalitat_2: rec.finalitat_2,
    finalitat_3: rec.finalitat_3,
    tipus_beneficiari: rec.tipus_beneficiari,
    codi_tipus_beneficiari: rec.codi_tipus_beneficiari,
    bases_reguladores_url_catal: rec.bases_reguladores_url_catal,
    bases_reguladores_url_castell: rec.bases_reguladores_url_castell,
    instrument: rec.instrument,
    ajut_estat: rec.ajut_estat,
  };
}

async function processBatch(
  records: RaiscSodaRecord[],
  stats: { processed: number; skipped: number }
) {
  const entityMap = new Map<string, MappedEntity>();
  const grantBuffer: MappedGrant[] = [];

  for (const rec of records) {
    const row = sodaToRaiscRow(rec);

    if (!row.ra_social_del_beneficiari?.trim() && !isNonPublishable(row)) {
      stats.skipped++;
      continue;
    }

    const entity = mapToEntity(row);
    const existing = entityMap.get(entity.slug);
    if (!existing || (entity.cif && !existing.cif)) {
      entityMap.set(entity.slug, entity);
    }

    const grant = mapToGrant(row, entity.slug);
    if (grant) {
      grantBuffer.push(grant);
    } else {
      stats.skipped++;
    }
  }

  const entities = Array.from(entityMap.values());
  if (entities.length > 0) {
    await upsertEntitiesBatch(supabase, entities);
  }
  if (grantBuffer.length > 0) {
    await insertGrantsBatch(supabase, grantBuffer);
  }

  stats.processed += grantBuffer.length;
}

async function main() {
  console.log("=== RAISC Gap Backfill ===");
  console.log(`Failed offsets to retry: ${FAILED_OFFSETS.length}`);
  console.log(`Batch size: ${BATCH_SIZE.toLocaleString()}`);

  await loadTerritorialMapping(supabase);

  const stats = { fetched: 0, processed: 0, skipped: 0 };
  let succeeded = 0;
  let failed = 0;

  for (const offset of FAILED_OFFSETS) {
    try {
      const records = await withRetry(
        () => fetchRaiscBatch(offset, BATCH_SIZE),
        5, // 5 retries instead of 3
        `fetch-offset-${offset}`
      );

      if (records.length === 0) {
        console.log(`  Offset ${offset.toLocaleString()}: 0 records (past end of dataset)`);
        succeeded++;
        continue;
      }

      stats.fetched += records.length;
      await processBatch(records, stats);
      succeeded++;
      console.log(`  Offset ${offset.toLocaleString()}: ${records.length.toLocaleString()} records processed ✓`);

      // Be polite to the API — 5s between batches to avoid 429s
      await new Promise((r) => setTimeout(r, 5000));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`  Offset ${offset.toLocaleString()}: FAILED — ${msg}`);
      failed++;
    }
  }

  console.log("\n=== Backfill Summary ===");
  console.log(`Batches succeeded: ${succeeded}/${FAILED_OFFSETS.length}`);
  console.log(`Batches failed:    ${failed}/${FAILED_OFFSETS.length}`);
  console.log(`Records fetched:   ${stats.fetched.toLocaleString()}`);
  console.log(`Records processed: ${stats.processed.toLocaleString()}`);
  console.log(`Records skipped:   ${stats.skipped.toLocaleString()}`);
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
