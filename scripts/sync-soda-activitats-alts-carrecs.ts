/**
 * sync-soda-activitats-alts-carrecs.ts
 *
 * Fetches the SODA dataset vdss-2ppz (activitats d'alts càrrecs) from
 * analisi.transparenciacatalunya.cat and saves raw data locally.
 * Optionally updates matched politicians in the local DB with activity JSONB.
 *
 * NOTE: Dataset vdss-2ppz is the SAME dataset already stored as soda_activitats.json
 * and imported via import-political-data.ts (source='activitats'). This script
 * provides a standalone sync entrypoint and enriches politicians with a JSONB
 * column containing the full activity declarations.
 *
 * Usage:
 *   npx tsx scripts/sync-soda-activitats-alts-carrecs.ts              # fetch + update DB
 *   npx tsx scripts/sync-soda-activitats-alts-carrecs.ts --dry-run    # fetch only, no DB writes
 *   npx tsx scripts/sync-soda-activitats-alts-carrecs.ts --fetch-only # fetch + save, skip DB
 */

import { execSync } from "child_process";
import * as fs from "fs";
import * as path from "path";
import { normalizeName } from "./lib/normalize";

// ---------------------------------------------------------------------------
// CLI flags
// ---------------------------------------------------------------------------
const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const FETCH_ONLY = args.includes("--fetch-only");

const BASE_URL =
  "https://analisi.transparenciacatalunya.cat/resource/vdss-2ppz.json";
const PAGE_SIZE = 1000;

const DATA_DIR = path.join(process.cwd(), "internal", "raw-political-data");
const OUTPUT_FILE = path.join(DATA_DIR, "soda_activitats_alts_carrecs.json");
const PSQL_PREFIX =
  "docker exec supabase_db_Menjometre psql -U postgres -t -A -F '|'";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function shellQuote(s: string): string {
  const escaped = s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  return `$'${escaped}'`;
}

function escapeSQL(s: string | null | undefined): string {
  if (s == null) return "";
  return s.replace(/'/g, "''");
}

function sqlStr(s: string | null | undefined): string {
  if (s == null || s === "") return "NULL";
  return `'${escapeSQL(s)}'`;
}

function runSQL(sql: string): string {
  if (DRY_RUN) {
    const preview = sql.length > 200 ? sql.slice(0, 200) + "..." : sql;
    console.log(`[DRY-RUN] ${preview}`);
    return "";
  }
  try {
    return execSync(`${PSQL_PREFIX} -c ${shellQuote(sql)}`, {
      encoding: "utf-8",
      timeout: 60000,
      maxBuffer: 50 * 1024 * 1024,
    }).trim();
  } catch (e: any) {
    console.error(`SQL error: ${e.stderr || e.message}`);
    throw e;
  }
}

function buildFullName(row: any): string {
  const parts: string[] = [];
  if (row.nom) parts.push(row.nom);
  if (row.primer_cognom) parts.push(row.primer_cognom);
  if (row.segon_cognom) parts.push(row.segon_cognom);
  return parts.join(" ");
}

// Activity fields we want to collect into JSONB
const ACTIVITY_FIELDS = [
  "activitat_sector_public",
  "exercici_carrecs",
  "representacio_organs_colegiats",
  "representacio_consells",
  "missions_temporals",
  "participacio_organs",
  "pertinenca_consells_administracio",
  "carrecs_electius_compatibles",
  "administracio_patrimoni",
  "administracio_patrimoni_personal",
  "participacio_ocasional",
  "participacio_seminaris",
  "produccio_creacio_literaries",
  "participacio_entitats_sense",
] as const;

// ---------------------------------------------------------------------------
// Batch execution
// ---------------------------------------------------------------------------
function executeBatch(statements: string[]): void {
  if (DRY_RUN) {
    console.log(
      `  [DRY-RUN] Would execute ${statements.length} SQL statements.`
    );
    for (const s of statements.slice(0, 3)) {
      const preview = s.length > 200 ? s.slice(0, 200) + "..." : s;
      console.log(`    ${preview}`);
    }
    if (statements.length > 3) {
      console.log(`    ... and ${statements.length - 3} more.`);
    }
    return;
  }

  const BATCH_SIZE = 50;
  let executed = 0;

  for (let i = 0; i < statements.length; i += BATCH_SIZE) {
    const batch = statements.slice(i, i + BATCH_SIZE);
    const combined = batch.join(" ");

    try {
      execSync(`${PSQL_PREFIX} -c ${shellQuote(combined)}`, {
        encoding: "utf-8",
        timeout: 60000,
        maxBuffer: 50 * 1024 * 1024,
      });
    } catch {
      console.log(
        `  Batch ${Math.floor(i / BATCH_SIZE) + 1} failed, retrying individually...`
      );
      for (const stmt of batch) {
        try {
          execSync(`${PSQL_PREFIX} -c ${shellQuote(stmt)}`, {
            encoding: "utf-8",
            timeout: 30000,
            maxBuffer: 10 * 1024 * 1024,
          });
        } catch (e2: any) {
          const preview =
            stmt.length > 300 ? stmt.slice(0, 300) + "..." : stmt;
          console.error(`  ERROR on statement: ${preview}`);
          console.error(`  ${(e2 as Error).message?.slice(0, 200)}`);
        }
      }
    }

    executed += batch.length;
    if (executed % 200 === 0 || executed === statements.length) {
      console.log(`  Progress: ${executed}/${statements.length} statements`);
    }
  }
}

// ---------------------------------------------------------------------------
// Step 1: Fetch all records from SODA API
// ---------------------------------------------------------------------------
async function fetchAllRecords(): Promise<any[]> {
  console.log("\n=== Step 1: Fetch SODA dataset vdss-2ppz ===\n");

  const allRecords: any[] = [];
  let offset = 0;

  while (true) {
    const url = `${BASE_URL}?$limit=${PAGE_SIZE}&$offset=${offset}`;
    console.log(`  Fetching offset=${offset} ...`);

    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    const batch: any[] = await response.json();
    console.log(`  Got ${batch.length} records`);

    allRecords.push(...batch);

    if (batch.length < PAGE_SIZE) {
      break;
    }
    offset += PAGE_SIZE;
  }

  console.log(`  Total fetched: ${allRecords.length} records`);
  return allRecords;
}

// ---------------------------------------------------------------------------
// Step 2: Save raw data
// ---------------------------------------------------------------------------
function saveRawData(records: any[]): void {
  console.log("\n=== Step 2: Save raw data ===\n");

  // Ensure directory exists
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  fs.writeFileSync(OUTPUT_FILE, JSON.stringify(records, null, 2), "utf-8");
  const sizeMB = (fs.statSync(OUTPUT_FILE).size / 1024 / 1024).toFixed(2);
  console.log(`  Saved ${records.length} records to ${OUTPUT_FILE} (${sizeMB} MB)`);
}

// ---------------------------------------------------------------------------
// Step 3: Print summary stats
// ---------------------------------------------------------------------------
function printSummary(records: any[]): void {
  console.log("\n=== Summary Stats ===\n");

  // Unique people
  const uniqueNames = new Set<string>();
  for (const r of records) {
    uniqueNames.add(normalizeName(buildFullName(r)));
  }
  console.log(`  Total records: ${records.length}`);
  console.log(`  Unique people (by normalized name): ${uniqueNames.size}`);

  // Status breakdown
  const statusCounts: Record<string, number> = {};
  for (const r of records) {
    const status = r.situaci_carrec || "unknown";
    statusCounts[status] = (statusCounts[status] || 0) + 1;
  }
  console.log(`  Status breakdown:`);
  for (const [status, count] of Object.entries(statusCounts).sort(
    (a, b) => b[1] - a[1]
  )) {
    console.log(`    ${status}: ${count}`);
  }

  // Date range (appointment dates)
  const dates = records
    .map((r) => r.data_nomenament)
    .filter((d: string) => d && d !== "NA")
    .map((d: string) => {
      const m = d.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
      if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
      // Handle "D/M/YYYY | D/M/YYYY" pipe-separated dates (some records have these)
      const iso = d.match(/^(\d{4}-\d{2}-\d{2})/);
      if (iso) return iso[1];
      return null;
    })
    .filter((d): d is string => d !== null)
    .sort();
  if (dates.length > 0) {
    console.log(`  Appointment date range: ${dates[0]} to ${dates[dates.length - 1]}`);
  }

  // Departments
  const departments = new Set(records.map((r: any) => r.departament).filter(Boolean));
  console.log(`  Unique departments: ${departments.size}`);

  // Activity field coverage
  console.log(`  Activity field coverage:`);
  for (const field of ACTIVITY_FIELDS) {
    const nonNA = records.filter(
      (r: any) => r[field] && r[field] !== "NA"
    ).length;
    if (nonNA > 0) {
      console.log(`    ${field}: ${nonNA}/${records.length} have data`);
    }
  }

  // Fields available
  if (records.length > 0) {
    console.log(`  Fields available: ${Object.keys(records[0]).sort().join(", ")}`);
  }
}

// ---------------------------------------------------------------------------
// Step 4: Update politicians with activity JSONB
// ---------------------------------------------------------------------------
function updatePoliticians(records: any[]): void {
  console.log("\n=== Step 4: Update politicians with activity declarations ===\n");

  if (FETCH_ONLY) {
    console.log("  --fetch-only: skipping DB updates.");
    return;
  }

  // Ensure activity_declarations column exists (JSONB)
  const addColumnSQL = `
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'politicians' AND column_name = 'activity_declarations'
      ) THEN
        ALTER TABLE politicians ADD COLUMN activity_declarations JSONB;
      END IF;
    END $$;
  `;

  if (!DRY_RUN) {
    console.log("  Ensuring activity_declarations column exists...");
    runSQL(addColumnSQL);
  } else {
    console.log("  [DRY-RUN] Would add activity_declarations JSONB column if missing.");
  }

  // Build name_normalized → politician_id lookup
  let nameMap: Map<string, string>;
  if (DRY_RUN) {
    nameMap = new Map();
  } else {
    const rows = runSQL(
      "SELECT name_normalized, id FROM politicians ORDER BY CASE source WHEN 'retribucions' THEN 1 WHEN 'activitats' THEN 2 WHEN 'parlament' THEN 3 ELSE 4 END;"
    );
    nameMap = new Map();
    for (const line of rows.split("\n")) {
      if (!line.trim()) continue;
      const [nameNorm, id] = line.split("|");
      if (!nameMap.has(nameNorm)) {
        nameMap.set(nameNorm, id);
      }
    }
    console.log(`  Politician lookup: ${nameMap.size} unique normalized names`);
  }

  // Build UPDATE statements
  const sqlStatements: string[] = [];
  let matched = 0;
  let unmatched = 0;

  for (const row of records) {
    const fullName = buildFullName(row);
    const nameNorm = normalizeName(fullName);
    const politicianId = nameMap.get(nameNorm);

    if (!politicianId && !DRY_RUN) {
      unmatched++;
      continue;
    }

    // Build activity JSONB object (exclude NA values)
    const activities: Record<string, string> = {};
    for (const field of ACTIVITY_FIELDS) {
      const val = row[field];
      if (val && val !== "NA") {
        activities[field] = val;
      }
    }

    // Also include metadata
    if (row.situaci_carrec) activities.situaci_carrec = row.situaci_carrec;

    const activitiesJson = JSON.stringify(activities);

    if (DRY_RUN) {
      sqlStatements.push(
        `UPDATE politicians SET activity_declarations = '${escapeSQL(activitiesJson)}'::jsonb WHERE name_normalized = '${escapeSQL(nameNorm)}' AND source = 'activitats';`
      );
    } else {
      // Update the activitats source row (most specific match)
      // Fall back to any source if no activitats row
      sqlStatements.push(
        `UPDATE politicians SET activity_declarations = '${escapeSQL(activitiesJson)}'::jsonb, updated_at = NOW() WHERE id = '${politicianId}';`
      );
    }
    matched++;
  }

  console.log(`  Matched: ${matched} | Unmatched: ${unmatched}`);
  console.log(`  Executing ${sqlStatements.length} UPDATE statements...`);
  executeBatch(sqlStatements);

  if (!DRY_RUN) {
    const count = runSQL(
      "SELECT COUNT(*) FROM politicians WHERE activity_declarations IS NOT NULL;"
    );
    console.log(`  Politicians with activity_declarations: ${count}`);
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main(): Promise<void> {
  console.log("=== Sync SODA Activitats Alts Càrrecs (vdss-2ppz) ===");
  console.log(`  Dry run: ${DRY_RUN}`);
  console.log(`  Fetch only: ${FETCH_ONLY}`);
  console.log(`  Output: ${OUTPUT_FILE}`);

  const startTime = Date.now();

  // Step 1: Fetch
  const records = await fetchAllRecords();

  // Step 2: Save raw
  saveRawData(records);

  // Step 3: Summary
  printSummary(records);

  // Step 4: Update DB
  updatePoliticians(records);

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log(`\n=== Done in ${elapsed}s ===`);
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
