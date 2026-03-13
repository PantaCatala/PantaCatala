/**
 * Backfill regulatory URLs for existing RAISC grants.
 *
 * Generates batched UPDATE statements that use the raisc_clau unique index.
 * Processes in chunks of 5000 via VALUES + JOIN to leverage index lookups.
 *
 * Usage:
 *   npx tsx scripts/backfill-regulatory-urls.ts
 */

import { execSync, spawn } from "child_process";
import { createReadStream } from "fs";
import { parse } from "csv-parse";
import path from "path";

const CSV_DIR = path.join(process.cwd(), "Grants_Database_Cat");
const ALL_FILES = [
  "concessions_2022.csv",
  "concessions_2023.csv",
  "concessions_2024.csv",
  "concessions_2025.csv",
  "concessions_2026.csv",
];
const BATCH_SIZE = 5000;
const DB_CONTAINER = execSync(
  'docker ps --filter "name=supabase_db" --format "{{.Names}}"'
).toString().trim();

function escSql(s: string): string {
  return s.replace(/'/g, "''");
}

function runSql(sql: string): string {
  return execSync(
    `docker exec -i ${DB_CONTAINER} psql -U postgres -t`,
    { input: sql, encoding: "utf-8", maxBuffer: 50 * 1024 * 1024 }
  );
}

interface UrlRow {
  clau: string;
  urlCa: string;
  urlEs: string;
}

function buildBatchUpdate(batch: UrlRow[]): string {
  const values = batch.map(
    (r) => `('${escSql(r.clau)}','${escSql(r.urlCa)}','${escSql(r.urlEs)}')`
  ).join(",");

  return `UPDATE grants g SET regulatory_url_ca = NULLIF(v.url_ca, ''), regulatory_url_es = NULLIF(v.url_es, '') FROM (VALUES ${values}) AS v(clau, url_ca, url_es) WHERE g.raisc_clau = v.clau AND g.regulatory_url_ca IS NULL;\n`;
}

async function main() {
  console.log("=== Backfill Regulatory URLs (batched index-lookup) ===\n");
  const totalStart = Date.now();
  let totalRows = 0;
  let totalBatches = 0;

  for (const filename of ALL_FILES) {
    const filepath = path.join(CSV_DIR, filename);
    const fileStart = Date.now();
    console.log(`\n--- ${filename} ---`);

    const parser = createReadStream(filepath, { encoding: "utf-8" }).pipe(
      parse({ columns: true, skip_empty_lines: true, relax_column_count: true, trim: true })
    );

    let batch: UrlRow[] = [];
    let fileRows = 0;
    let fileBatches = 0;

    for await (const row of parser) {
      const clau = row.clau?.trim();
      const urlCa = row.bases_reguladores_url_catal?.trim() || "";
      const urlEs = row.bases_reguladores_url_castell?.trim() || "";

      if (!clau || (!urlCa && !urlEs)) continue;

      batch.push({ clau, urlCa, urlEs });
      fileRows++;

      if (batch.length >= BATCH_SIZE) {
        const sql = buildBatchUpdate(batch);
        runSql(sql);
        batch = [];
        fileBatches++;

        if (fileBatches % 100 === 0) {
          console.log(`  ${fileBatches * BATCH_SIZE} rows processed...`);
        }
      }
    }

    if (batch.length > 0) {
      runSql(buildBatchUpdate(batch));
      fileBatches++;
    }

    const elapsed = ((Date.now() - fileStart) / 1000).toFixed(1);
    console.log(`  ${fileRows} rows, ${fileBatches} batches, ${elapsed}s`);

    totalRows += fileRows;
    totalBatches += fileBatches;
  }

  // Verify
  const result = runSql("SELECT count(*) FROM grants WHERE regulatory_url_ca IS NOT NULL;");
  console.log(`\nGrants with regulatory_url_ca: ${result.trim()}`);
  console.log(`Total processed: ${totalRows} rows in ${totalBatches} batches`);

  const totalElapsed = ((Date.now() - totalStart) / 1000).toFixed(1);
  console.log(`Total time: ${totalElapsed}s`);
  console.log("\n=== Done ===");
}

main().catch(console.error);
