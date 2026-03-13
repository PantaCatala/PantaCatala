/**
 * Menjometre RAISC SODA Sync Script
 *
 * Imports RAISC data from the public SODA API (dataset s9xt-n979)
 * instead of local CSV files. ~19.5M records.
 *
 * Parallel fetching (10 concurrent) + parallel DB writes (5 concurrent)
 * for ~20-25 min total import time.
 *
 * Usage:
 *   npx tsx scripts/sync-raisc-soda.ts --full [--skip-aggregation]
 *   npx tsx scripts/sync-raisc-soda.ts --resume [--skip-aggregation]
 *   npx tsx scripts/sync-raisc-soda.ts --dry-run
 *   npx tsx scripts/sync-raisc-soda.ts --full --concurrency=5
 */

import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import {
  fetchRaiscBatch,
  fetchRaiscCount,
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
  type RaiscRow,
  type MappedEntity,
  type MappedGrant,
} from "./lib/raisc-helpers";

config({ path: ".env.local" });

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

// ============================================================
// SODA record → RaiscRow adapter
// ============================================================

/**
 * Convert a SODA API record to the RaiscRow interface used by shared helpers.
 * SODA fields use the same names as CSV columns but values are trimmed
 * and dates come as ISO floating timestamps instead of DD/MM/YYYY.
 */
function sodaToRaiscRow(rec: RaiscSodaRecord): RaiscRow {
  return {
    clau: rec.clau ?? "",
    entitat_oo_aa_o_departament: rec.entitat_oo_aa_o_departament ?? "",
    entitat_oo_aa_o_departament_1: rec.entitat_oo_aa_o_departament_1 ?? "",
    codi_raisc: rec.codi_raisc ?? "",
    codi_bdns: rec.codi_bdns ?? "",
    discriminador_de_la_concessi: rec.discriminador_de_la_concessi ?? "",
    any_de_la_convocat_ria: rec.any_de_la_convocat_ria ?? "",
    objecte_de_la_convocat_ria: rec.objecte_de_la_convocat_ria ?? "",
    t_tol_convocat_ria_catal: rec.t_tol_convocat_ria_catal ?? "",
    t_tol_convocat_ria_castell: rec.t_tol_convocat_ria_castell ?? "",
    bases_reguladores_url_catal: rec.bases_reguladores_url_catal ?? "",
    bases_reguladores_url_castell: rec.bases_reguladores_url_castell ?? "",
    subfinalitat_codi: rec.subfinalitat_codi ?? "",
    subfinalitat: rec.subfinalitat ?? "",
    finalitat_rais_codi: rec.finalitat_rais_codi ?? "",
    finalitat_rais: rec.finalitat_rais ?? "",
    finalitat_p_blica_codi: rec.finalitat_p_blica_codi ?? "",
    finalitat_p_blica: rec.finalitat_p_blica ?? "",
    tipus_d_instument_d_ajut: rec.tipus_d_instument_d_ajut ?? "",
    tipus_d_instument_d_ajut_1: rec.tipus_d_instument_d_ajut_1 ?? "",
    aplicaci_pressupost_ria: rec.aplicaci_pressupost_ria ?? "",
    tipus_de_beneficiaris_codi: rec.tipus_de_beneficiaris_codi ?? "",
    tipus_de_beneficiaris: rec.tipus_de_beneficiaris ?? "",
    cif_beneficiari: rec.cif_beneficiari ?? "",
    ra_social_del_beneficiari: rec.ra_social_del_beneficiari ?? "",
    codi_territorial: rec.codi_territorial ?? "",
    ajut_d_estat: rec.ajut_d_estat ?? "",
    ajut_d_estat_mecanisme_d_autoritzaci_codi: "",
    ajut_d_estat_mecanisme_d_autoritzaci_: "",
    ajut_d_estat_reglament_ue: "",
    ajut_d_estat_reglament_ue_1: "",
    ajut_d_estat_refer_ncia_ue: "",
    ajut_d_estat_objectius_del_1: "",
    data_concessi: rec.data_concessi ?? "",
    import_subvenci_pr_stec_ajut: rec.import_subvenci_pr_stec_ajut ?? "",
    import_ajuda_equivalent: "",
    administraci_codi: rec.administraci_codi ?? "",
    administraci_: rec.administraci_ ?? "",
    departament_o_entitat_local_d_adscripci_codi:
      rec.departament_o_entitat_local_d_adscripci_codi ?? "",
    departament_o_entitat_local_d_adscripci_:
      rec.departament_o_entitat_local_d_adscripci_ ?? "",
  };
}

// ============================================================
// Sync log
// ============================================================

async function createSyncLog() {
  const { data, error } = await supabase
    .from("data_sync_log")
    .insert({
      status: "running",
      data_source: "raisc_concessions",
      error_message: "source:soda_api",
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
    .like("error_message", "source:soda_api%")
    .eq("status", "completed")
    .order("completed_at", { ascending: false })
    .limit(1)
    .single();

  return data?.last_offset || 0;
}

// ============================================================
// Process batch: map SODA records → entities + grants → DB
// ============================================================

async function processBatch(
  records: RaiscSodaRecord[],
  stats: { processed: number; skipped: number }
) {
  const entityMap = new Map<string, MappedEntity>();
  const grantBuffer: MappedGrant[] = [];

  for (const rec of records) {
    const row = sodaToRaiscRow(rec);

    // Skip empty beneficiary names
    if (!row.ra_social_del_beneficiari?.trim() && !isNonPublishable(row)) {
      stats.skipped++;
      continue;
    }

    const entity = mapToEntity(row);
    const existing = entityMap.get(entity.slug);
    if (!existing) {
      entityMap.set(entity.slug, entity);
    } else {
      if (entity.cif && !existing.cif) existing.cif = entity.cif;
      if (entity.comarca && !existing.comarca) {
        existing.comarca = entity.comarca;
        existing.comarca_code = entity.comarca_code;
        existing.province_code = entity.province_code;
      }
    }

    const grant = mapToGrant(row, entity.slug);
    if (grant) {
      grantBuffer.push(grant);
    } else {
      stats.skipped++;
    }
  }

  // Upsert entities
  await upsertEntitiesBatch(supabase, entityMap);

  // Insert grants
  const result = await insertGrantsBatch(supabase, grantBuffer);
  stats.processed += result.processed;
  stats.skipped += result.skipped;
}

// ============================================================
// Parallel fetch orchestrator
// ============================================================

async function runParallelFetch(
  totalCount: number,
  startOffset: number,
  concurrency: number,
  batchSize: number,
  dryRun: boolean,
  syncId: string | null
) {
  const stats = { fetched: 0, processed: 0, skipped: 0 };
  let currentOffset = startOffset;

  // Semaphore for concurrent DB writes
  let activeWrites = 0;
  const maxWrites = Math.min(concurrency, 5);
  const writeQueue: Promise<void>[] = [];

  const startTime = Date.now();

  while (currentOffset < totalCount) {
    // Build fetch tasks (up to concurrency)
    const fetchTasks: { offset: number; size: number }[] = [];
    for (let i = 0; i < concurrency && currentOffset < totalCount; i++) {
      const size = Math.min(batchSize, totalCount - currentOffset);
      fetchTasks.push({ offset: currentOffset, size });
      currentOffset += size;
    }

    // Fetch all batches in parallel
    console.log(
      `  Fetching ${fetchTasks.length} batches (offsets ${fetchTasks[0].offset.toLocaleString()}-${(fetchTasks[fetchTasks.length - 1].offset + fetchTasks[fetchTasks.length - 1].size).toLocaleString()})...`
    );

    const fetchResults = await Promise.all(
      fetchTasks.map(({ offset, size }) =>
        withRetry(
          () => fetchRaiscBatch(offset, size),
          3,
          `fetch-offset-${offset}`
        ).catch((err) => {
          console.error(`  Fetch error at offset ${offset}: ${err.message}`);
          return [] as RaiscSodaRecord[];
        })
      )
    );

    for (const records of fetchResults) {
      stats.fetched += records.length;

      if (dryRun) {
        // In dry run, just count and show sample
        if (stats.fetched <= 10) {
          for (const rec of records.slice(0, 10 - (stats.fetched - records.length))) {
            console.log(`    Sample: ${rec.ra_social_del_beneficiari} | ${rec.import_subvenci_pr_stec_ajut} | ${rec.data_concessi}`);
          }
        }
        continue;
      }

      // Queue DB write with concurrency limit
      while (activeWrites >= maxWrites) {
        await Promise.race(writeQueue);
      }

      activeWrites++;
      const writePromise = processBatch(records, stats)
        .then(() => {
          activeWrites--;
          const idx = writeQueue.indexOf(writePromise);
          if (idx >= 0) writeQueue.splice(idx, 1);
        })
        .catch((err) => {
          activeWrites--;
          const idx = writeQueue.indexOf(writePromise);
          if (idx >= 0) writeQueue.splice(idx, 1);
          console.error(`  Write error: ${err.message}`);
        });
      writeQueue.push(writePromise);
    }

    // Progress update
    const elapsed = ((Date.now() - startTime) / 1000).toFixed(0);
    const pct = ((stats.fetched / totalCount) * 100).toFixed(1);
    console.log(
      `  Progress: ${stats.fetched.toLocaleString()}/${totalCount.toLocaleString()} (${pct}%) | processed: ${stats.processed.toLocaleString()} | ${elapsed}s`
    );

    // Update checkpoint
    if (syncId) {
      await updateSyncLog(syncId, {
        records_fetched: stats.fetched,
        records_processed: stats.processed,
        records_skipped: stats.skipped,
        last_offset: currentOffset,
      });
    }
  }

  // Wait for remaining writes
  await Promise.all(writeQueue);

  return stats;
}

// ============================================================
// Main
// ============================================================

async function main() {
  const args = process.argv.slice(2);
  const isDryRun = args.includes("--dry-run");
  const isFull = args.includes("--full");
  const isResume = args.includes("--resume");
  const skipAggregation = args.includes("--skip-aggregation");

  const concurrencyArg = args.find((a) => a.startsWith("--concurrency="));
  const concurrency = concurrencyArg
    ? parseInt(concurrencyArg.split("=")[1], 10) || 10
    : 10;

  const BATCH_SIZE = 50_000;

  console.log("=== Menjometre RAISC SODA Sync ===");
  console.log(`Source: SODA API (s9xt-n979)`);
  console.log(
    `Mode: ${isDryRun ? "dry-run" : isFull ? "full" : isResume ? "resume" : "full"}`
  );
  console.log(`Concurrency: ${concurrency} fetchers`);
  console.log(`Batch size: ${BATCH_SIZE.toLocaleString()}`);

  // Load territorial mapping
  await loadTerritorialMapping(supabase);

  // Get total count from API
  console.log("\nFetching record count...");
  const totalCount = await fetchRaiscCount();
  console.log(`Total RAISC records in SODA: ${totalCount.toLocaleString()}`);

  if (totalCount === 0) {
    console.log("No records found. Exiting.");
    return;
  }

  let startOffset = 0;
  if (isResume && !isFull) {
    startOffset = await getLastOffset();
    if (startOffset > 0) {
      console.log(`Resuming from offset ${startOffset.toLocaleString()}`);
    }
  }

  const syncId = isDryRun ? null : await createSyncLog();

  if (isDryRun) {
    console.log("\nDRY RUN — fetching first 10 records only");
    const sample = await fetchRaiscBatch(0, 10);
    console.log(`\nFetched ${sample.length} sample records:`);
    for (const rec of sample) {
      const row = sodaToRaiscRow(rec);
      console.log(
        `  clau=${row.clau} | ${row.ra_social_del_beneficiari} | CIF=${row.cif_beneficiari} | ${row.import_subvenci_pr_stec_ajut} EUR | ${row.data_concessi} | ${row.codi_territorial}`
      );
    }
    console.log("\nField mapping validation:");
    if (sample.length > 0) {
      const row = sodaToRaiscRow(sample[0]);
      const entity = mapToEntity(row);
      const grant = mapToGrant(row, entity.slug);
      console.log(`  Entity: slug=${entity.slug}, name=${entity.name}, cif=${entity.cif}, comarca=${entity.comarca}`);
      if (grant) {
        console.log(`  Grant: amount=${grant.amount}, dept=${grant.department}, year=${grant.grant_year}, date=${grant.grant_date}, raisc_clau=${grant.raisc_clau}`);
      }
    }
    console.log("\nDry run complete.");
    return;
  }

  console.log(`\nStarting parallel sync...`);
  const startTime = Date.now();

  const stats = await runParallelFetch(
    totalCount,
    startOffset,
    concurrency,
    BATCH_SIZE,
    false,
    syncId
  );

  const elapsed = ((Date.now() - startTime) / 1000 / 60).toFixed(1);

  // Mark complete
  if (syncId) {
    await updateSyncLog(syncId, {
      status: "completed",
      completed_at: new Date().toISOString(),
      records_fetched: stats.fetched,
      records_processed: stats.processed,
      records_skipped: stats.skipped,
      last_offset: totalCount,
    });
  }

  console.log("\n=== Sync Summary ===");
  console.log(`Records fetched:   ${stats.fetched.toLocaleString()}`);
  console.log(`Records processed: ${stats.processed.toLocaleString()}`);
  console.log(`Records skipped:   ${stats.skipped.toLocaleString()}`);
  console.log(`Time: ${elapsed} minutes`);

  if (!skipAggregation) {
    console.log(
      "\nNote: Run 'npx tsx scripts/aggregate-stats.ts' to update entity totals."
    );
  }

  console.log("\nDone.");
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
