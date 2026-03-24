/**
 * sync-soda-expresidents.ts
 *
 * Fetches datasets rhe4-23ak (retribucions expresidents) and ss75-uc8f
 * (retribucions exconsellers) from analisi.transparenciacatalunya.cat.
 *
 * 47 + 73 = 120 records of post-cessation compensation.
 * Shows who continues receiving public money AFTER leaving office.
 *
 * Usage:
 *   npx tsx scripts/sync-soda-expresidents.ts              # fetch + update DB
 *   npx tsx scripts/sync-soda-expresidents.ts --dry-run    # preview only
 *   npx tsx scripts/sync-soda-expresidents.ts --fetch-only # save raw data, skip DB
 */

import { execSync } from "child_process";
import * as fs from "fs";
import * as path from "path";
import { normalizeName } from "./lib/normalize";

const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const FETCH_ONLY = args.includes("--fetch-only");

const DATASETS = [
  {
    id: "rhe4-23ak",
    label: "expresidents",
    peerGroup: "President",
  },
  {
    id: "ss75-uc8f",
    label: "exconsellers",
    peerGroup: "Conseller",
  },
];

const BASE_DOMAIN = "https://analisi.transparenciacatalunya.cat/resource";
const PAGE_SIZE = 1000;

const DATA_DIR = path.join(process.cwd(), "internal", "raw-political-data");
const PSQL_PREFIX =
  "docker exec supabase_db_Menjometre psql -U postgres -t -A -F '|'";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function shellQuote(s: string): string {
  const escaped = s
    .replace(/\\/g, "\\\\")
    .replace(/'/g, "\\'")
    .replace(/\n/g, "\\n")
    .replace(/\t/g, "\\t")
    .replace(/\0/g, "");
  return `$'${escaped}'`;
}

function escapeSQL(s: string | null | undefined): string {
  if (s == null) return "";
  return s.replace(/'/g, "''");
}

function sqlStr(s: string | null | undefined): string {
  if (s == null || s === "" || s === "NA") return "NULL";
  return `'${escapeSQL(s)}'`;
}

function sqlNum(n: number | null | undefined): string {
  if (n == null || isNaN(n)) return "NULL";
  return String(n);
}

function sqlDate(s: string | null | undefined): string {
  if (!s || s === "NA") return "NULL";
  const iso = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (iso) return `'${iso[1]}'`;
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return `'${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}'`;
  return "NULL";
}

function runSQL(sql: string): string {
  if (DRY_RUN) {
    const preview = sql.length > 300 ? sql.slice(0, 300) + "..." : sql;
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

function rows(sql: string): string[][] {
  const raw = runSQL(sql);
  if (!raw) return [];
  return raw
    .split("\n")
    .filter(Boolean)
    .map((l) => l.split("|"));
}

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
// Normalized record from either dataset
// ---------------------------------------------------------------------------
interface ExRecord {
  name: string;
  name_normalized: string;
  sex: string | null;
  year: number;
  amount: number;
  concept: string | null;
  start_date: string | null; // ISO
  end_date: string | null; // ISO
  observations: string | null;
  dataset: string; // 'expresidents' | 'exconsellers'
  peer_group: string;
}

// ---------------------------------------------------------------------------
// Step 1: Fetch
// ---------------------------------------------------------------------------
async function fetchDataset(
  datasetId: string,
  label: string
): Promise<any[]> {
  console.log(`\n  Fetching ${label} (${datasetId})...`);

  const allRecords: any[] = [];
  let offset = 0;

  while (true) {
    const url = `${BASE_DOMAIN}/${datasetId}.json?$limit=${PAGE_SIZE}&$offset=${offset}`;
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }
    const batch: any[] = await response.json();
    allRecords.push(...batch);
    if (batch.length < PAGE_SIZE) break;
    offset += PAGE_SIZE;
  }

  console.log(`    Got ${allRecords.length} records`);
  return allRecords;
}

async function fetchAllRecords(): Promise<{
  all: ExRecord[];
  rawPresidents: any[];
  rawConsellers: any[];
}> {
  console.log("\n=== Step 1: Fetch SODA datasets ===");

  const rawPresidents = await fetchDataset(
    DATASETS[0].id,
    DATASETS[0].label
  );
  const rawConsellers = await fetchDataset(
    DATASETS[1].id,
    DATASETS[1].label
  );

  // Normalize into a common format
  const all: ExRecord[] = [];

  for (const r of rawPresidents) {
    if (!r.nom_cognoms) continue;
    all.push({
      name: r.nom_cognoms,
      name_normalized: normalizeName(r.nom_cognoms),
      sex: r.sexe === "Home" ? "H" : r.sexe === "Dona" ? "D" : null,
      year: parseInt(r.any) || 0,
      amount: parseFloat(r.import_integre_percebut) || 0,
      concept: r.concepte || null,
      start_date: r.inici_remuneracio
        ? (r.inici_remuneracio.match(/^(\d{4}-\d{2}-\d{2})/)?.[1] ?? null)
        : null,
      end_date: r.fi_remuneracio
        ? (r.fi_remuneracio.match(/^(\d{4}-\d{2}-\d{2})/)?.[1] ?? null)
        : null,
      observations: r.observacions || null,
      dataset: "expresidents",
      peer_group: "President",
    });
  }

  for (const r of rawConsellers) {
    if (!r.nom_cognoms) continue;
    all.push({
      name: r.nom_cognoms,
      name_normalized: normalizeName(r.nom_cognoms),
      sex: r.sexe === "Home" ? "H" : r.sexe === "Dona" ? "D" : null,
      year: parseInt(r.any) || 0,
      amount: parseFloat(r.import_integre_percebut) || 0,
      concept: r.concepte || null,
      start_date: r.inici_remuneracio
        ? (r.inici_remuneracio.match(/^(\d{4}-\d{2}-\d{2})/)?.[1] ?? null)
        : null,
      end_date: r.fi_remuneracio
        ? (r.fi_remuneracio.match(/^(\d{4}-\d{2}-\d{2})/)?.[1] ?? null)
        : null,
      observations: r.observacions || null,
      dataset: "exconsellers",
      peer_group: "Conseller",
    });
  }

  console.log(`\n  Total combined: ${all.length} records`);
  return { all, rawPresidents, rawConsellers };
}

// ---------------------------------------------------------------------------
// Step 2: Save raw data
// ---------------------------------------------------------------------------
function saveRawData(rawPresidents: any[], rawConsellers: any[]): void {
  console.log("\n=== Step 2: Save raw data ===\n");

  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  const presFile = path.join(DATA_DIR, "soda_expresidents.json");
  const consFile = path.join(DATA_DIR, "soda_exconsellers.json");

  fs.writeFileSync(presFile, JSON.stringify(rawPresidents, null, 2), "utf-8");
  fs.writeFileSync(consFile, JSON.stringify(rawConsellers, null, 2), "utf-8");

  console.log(`  Saved ${rawPresidents.length} expresidents to ${presFile}`);
  console.log(`  Saved ${rawConsellers.length} exconsellers to ${consFile}`);
}

// ---------------------------------------------------------------------------
// Step 3: Summary
// ---------------------------------------------------------------------------
function printSummary(records: ExRecord[]): void {
  console.log("\n=== Summary Stats ===\n");

  const uniqueNames = new Set(records.map((r) => r.name_normalized));
  console.log(`  Total records: ${records.length}`);
  console.log(`  Unique people: ${uniqueNames.size}`);

  // By dataset
  const byDataset = new Map<string, ExRecord[]>();
  for (const r of records) {
    const arr = byDataset.get(r.dataset) || [];
    arr.push(r);
    byDataset.set(r.dataset, arr);
  }
  for (const [ds, recs] of byDataset) {
    const names = new Set(recs.map((r) => r.name_normalized));
    const totalAmount = recs.reduce((s, r) => s + r.amount, 0);
    console.log(
      `  ${ds}: ${recs.length} records, ${names.size} people, total=${totalAmount.toFixed(2)} EUR`
    );
  }

  // Year range
  const years = records.map((r) => r.year).filter((y) => y > 0);
  if (years.length > 0) {
    console.log(
      `  Year range: ${Math.min(...years)} to ${Math.max(...years)}`
    );
  }

  // Top earners
  const byPerson = new Map<string, { name: string; total: number }>();
  for (const r of records) {
    const existing = byPerson.get(r.name_normalized) || {
      name: r.name,
      total: 0,
    };
    existing.total += r.amount;
    byPerson.set(r.name_normalized, existing);
  }
  const sorted = [...byPerson.values()].sort((a, b) => b.total - a.total);
  console.log(`  Top earners (cumulative):`);
  for (const p of sorted.slice(0, 10)) {
    console.log(`    ${p.name}: ${p.total.toFixed(2)} EUR`);
  }

  // Concept breakdown
  const byConcept = new Map<string, number>();
  for (const r of records) {
    const c = r.concept || "unknown";
    byConcept.set(c, (byConcept.get(c) || 0) + 1);
  }
  console.log(`  By concept:`);
  for (const [c, n] of [...byConcept.entries()].sort((a, b) => b[1] - a[1])) {
    console.log(`    ${c}: ${n}`);
  }

  // Zero amount records
  const zeros = records.filter((r) => r.amount === 0);
  if (zeros.length > 0) {
    console.log(
      `  Records with zero amount: ${zeros.length} (${zeros.map((r) => r.name).join(", ")})`
    );
  }
}

// ---------------------------------------------------------------------------
// Step 4: Upsert
// ---------------------------------------------------------------------------
function upsertPoliticians(records: ExRecord[]): void {
  console.log("\n=== Step 4: Upsert politicians and positions ===\n");

  if (FETCH_ONLY) {
    console.log("  --fetch-only: skipping DB updates.");
    return;
  }

  // Ensure post_cessation_compensation column exists
  const addColumnSQL = `
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'politicians' AND column_name = 'post_cessation_compensation'
      ) THEN
        ALTER TABLE politicians ADD COLUMN post_cessation_compensation JSONB;
      END IF;
    END $$;
  `;
  runSQL(addColumnSQL);

  // Build lookup
  let nameMap: Map<string, string>;
  if (DRY_RUN) {
    nameMap = new Map();
  } else {
    const allRows = rows(
      `SELECT name_normalized, id FROM politicians ORDER BY CASE source WHEN 'retribucions' THEN 1 WHEN 'activitats' THEN 2 WHEN 'parlament' THEN 3 ELSE 4 END`
    );
    nameMap = new Map();
    for (const r of allRows) {
      if (!nameMap.has(r[0])) {
        nameMap.set(r[0], r[1]);
      }
    }
    console.log(`  Politician lookup: ${nameMap.size} unique names`);
  }

  // Aggregate by person: sum total compensation, build JSONB
  const byPerson = new Map<
    string,
    {
      record: ExRecord;
      entries: Array<{
        year: number;
        amount: number;
        concept: string | null;
        start_date: string | null;
        end_date: string | null;
        observations: string | null;
      }>;
    }
  >();

  for (const r of records) {
    const existing = byPerson.get(r.name_normalized) || {
      record: r,
      entries: [],
    };
    existing.entries.push({
      year: r.year,
      amount: r.amount,
      concept: r.concept,
      start_date: r.start_date,
      end_date: r.end_date,
      observations: r.observations,
    });
    byPerson.set(r.name_normalized, existing);
  }

  const updateStatements: string[] = [];
  const positionStatements: string[] = [];
  let matched = 0;
  let unmatched = 0;

  for (const [nameNorm, data] of byPerson) {
    const pid = nameMap.get(nameNorm);
    if (!pid && !DRY_RUN) {
      unmatched++;
      continue;
    }
    matched++;

    const totalCompensation = data.entries.reduce(
      (s, e) => s + e.amount,
      0
    );
    const jsonb = JSON.stringify({
      dataset: data.record.dataset,
      total_compensation: totalCompensation,
      entries: data.entries,
    });

    if (pid) {
      updateStatements.push(
        `UPDATE politicians SET post_cessation_compensation = '${escapeSQL(jsonb)}'::jsonb, updated_at = NOW() WHERE id = '${escapeSQL(pid)}';`
      );

      // Insert position entries for each year (including zero — politically significant)
      for (const entry of data.entries) {
        const concept = entry.concept || `Compensació post-cessament (${data.record.dataset})`;
        positionStatements.push(
          `INSERT INTO politician_positions (politician_id, position, department, start_date, end_date, salary_eur, source) VALUES ('${escapeSQL(pid)}', ${sqlStr(concept)}, 'Compensació post-cessament', ${entry.start_date ? `'${entry.start_date}'` : "NULL"}, ${entry.end_date ? `'${entry.end_date}'` : "NULL"}, ${sqlNum(entry.amount)}, 'expresidents') ON CONFLICT (politician_id, source, COALESCE(position,''), COALESCE(start_date, '1900-01-01')) DO NOTHING;`
        );
      }
    }
  }

  console.log(`  Matched: ${matched}, Unmatched: ${unmatched}`);

  if (updateStatements.length > 0) {
    console.log(
      `\n  Updating ${updateStatements.length} politicians with compensation JSONB...`
    );
    executeBatch(updateStatements);
  }

  if (positionStatements.length > 0) {
    console.log(
      `\n  Inserting ${positionStatements.length} position entries...`
    );
    executeBatch(positionStatements);
  }

  // Verification
  if (!DRY_RUN) {
    const withComp = runSQL(
      "SELECT COUNT(*) FROM politicians WHERE post_cessation_compensation IS NOT NULL;"
    );
    const posCount = runSQL(
      "SELECT COUNT(*) FROM politician_positions WHERE source = 'expresidents';"
    );
    console.log(`\n  Verification:`);
    console.log(`    Politicians with post_cessation_compensation: ${withComp}`);
    console.log(`    Positions with source='expresidents': ${posCount}`);
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main(): Promise<void> {
  console.log("=== Sync SODA Expresidents + Exconsellers ===");
  console.log(`  Dry run: ${DRY_RUN}`);
  console.log(`  Fetch only: ${FETCH_ONLY}`);

  const startTime = Date.now();

  const { all, rawPresidents, rawConsellers } = await fetchAllRecords();
  saveRawData(rawPresidents, rawConsellers);
  printSummary(all);
  upsertPoliticians(all);

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log(`\n=== Done in ${elapsed}s ===`);
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
