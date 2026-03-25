/**
 * sync-soda-directius-publics.ts
 *
 * Fetches dataset 62n8-i8x7 (Personal directiu d'entitats del sector públic)
 * from analisi.transparenciacatalunya.cat.
 *
 * 256 directors of public entities (ICS, CCMA, FGC, TMB, etc.) with salary.
 * Matches against existing politicians by normalized name; new people are inserted.
 * Positions inserted into politician_positions with source='directius_publics'.
 *
 * Usage:
 *   npx tsx scripts/sync-soda-directius-publics.ts              # fetch + update DB
 *   npx tsx scripts/sync-soda-directius-publics.ts --dry-run    # preview only
 *   npx tsx scripts/sync-soda-directius-publics.ts --fetch-only # save raw data, skip DB
 */

import { execSync } from "child_process";
import * as fs from "fs";
import * as path from "path";
import { normalizeName } from "./lib/normalize";

const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const FETCH_ONLY = args.includes("--fetch-only");

const BASE_URL =
  "https://analisi.transparenciacatalunya.cat/resource/62n8-i8x7.json";
const PAGE_SIZE = 1000;

const DATA_DIR = path.join(process.cwd(), "internal", "raw-political-data");
const OUTPUT_FILE = path.join(DATA_DIR, "soda_directius_publics.json");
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

/**
 * Parse "COGNOMS, NOM" → "NOM COGNOMS" for normalization.
 */
function parseNameFromCognomsNom(cognomsNom: string): string {
  const parts = cognomsNom.split(",").map((s) => s.trim());
  if (parts.length >= 2) {
    return `${parts.slice(1).join(" ")} ${parts[0]}`;
  }
  return cognomsNom;
}

// ---------------------------------------------------------------------------
// Step 1: Fetch all records from SODA API
// ---------------------------------------------------------------------------
async function fetchAllRecords(): Promise<any[]> {
  console.log("\n=== Step 1: Fetch SODA dataset 62n8-i8x7 (directius públics) ===\n");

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

    if (batch.length < PAGE_SIZE) break;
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

  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  fs.writeFileSync(OUTPUT_FILE, JSON.stringify(records, null, 2), "utf-8");
  const sizeMB = (fs.statSync(OUTPUT_FILE).size / 1024 / 1024).toFixed(2);
  console.log(
    `  Saved ${records.length} records to ${OUTPUT_FILE} (${sizeMB} MB)`
  );
}

// ---------------------------------------------------------------------------
// Step 3: Print summary stats
// ---------------------------------------------------------------------------
function printSummary(records: any[]): void {
  console.log("\n=== Summary Stats ===\n");

  const uniqueNames = new Set<string>();
  for (const r of records) {
    if (r.cognoms_i_nom) {
      uniqueNames.add(normalizeName(parseNameFromCognomsNom(r.cognoms_i_nom)));
    }
  }
  console.log(`  Total records: ${records.length}`);
  console.log(`  Unique people (by normalized name): ${uniqueNames.size}`);

  // Entities breakdown
  const entities = new Map<string, number>();
  for (const r of records) {
    const entitat = r.entitat || "unknown";
    entities.set(entitat, (entities.get(entitat) || 0) + 1);
  }
  console.log(`  Unique entities: ${entities.size}`);
  console.log(`  Top entities:`);
  for (const [ent, count] of [...entities.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)) {
    console.log(`    ${ent}: ${count}`);
  }

  // Salary distribution
  const salaries = records
    .map((r) => parseFloat(r.retribuci_fixa_anual_prevista))
    .filter((s) => !isNaN(s) && s > 0);
  if (salaries.length > 0) {
    salaries.sort((a, b) => a - b);
    const min = salaries[0];
    const max = salaries[salaries.length - 1];
    const mid = salaries[Math.floor(salaries.length / 2)];
    const avg = salaries.reduce((s, v) => s + v, 0) / salaries.length;
    console.log(`  Salaries: min=${min.toFixed(0)} median=${mid.toFixed(0)} avg=${avg.toFixed(0)} max=${max.toFixed(0)} (n=${salaries.length})`);
  }

  // Departments
  const departments = new Set(records.map((r: any) => r.departament).filter(Boolean));
  console.log(`  Unique departments: ${departments.size}`);

  // Fields available
  if (records.length > 0) {
    console.log(`  Fields available: ${Object.keys(records[0]).sort().join(", ")}`);
  }
}

// ---------------------------------------------------------------------------
// Step 4: Upsert politicians and positions
// ---------------------------------------------------------------------------
function upsertPoliticians(records: any[]): void {
  console.log("\n=== Step 4: Upsert politicians and positions ===\n");

  if (FETCH_ONLY) {
    console.log("  --fetch-only: skipping DB updates.");
    return;
  }

  // Build name_normalized → politician lookup
  let nameMap: Map<string, { id: string; salary_eur: number | null }>;
  if (DRY_RUN) {
    nameMap = new Map();
  } else {
    const allRows = rows(
      `SELECT name_normalized, id, salary_eur FROM politicians ORDER BY CASE source WHEN 'retribucions' THEN 1 WHEN 'activitats' THEN 2 WHEN 'parlament' THEN 3 ELSE 4 END`
    );
    nameMap = new Map();
    for (const r of allRows) {
      if (!nameMap.has(r[0])) {
        nameMap.set(r[0], {
          id: r[1],
          salary_eur: r[2] ? parseFloat(r[2]) : null,
        });
      }
    }
    console.log(`  Politician lookup: ${nameMap.size} unique normalized names`);
  }

  const insertStatements: string[] = [];
  const positionStatements: string[] = [];
  const salaryUpdates: string[] = [];
  let matched = 0;
  let newPoliticians = 0;
  let salaryEnriched = 0;

  for (const row of records) {
    if (!row.cognoms_i_nom) continue;

    const fullName = parseNameFromCognomsNom(row.cognoms_i_nom);
    const nameNorm = normalizeName(fullName);
    const salary = row.retribuci_fixa_anual_prevista
      ? parseFloat(row.retribuci_fixa_anual_prevista)
      : null;
    const position = row.denominaci_del_lloc || null;
    const entitat = row.entitat || null;
    const departament = row.departament || null;

    const existing = nameMap.get(nameNorm);

    if (existing) {
      matched++;

      // Enrich salary if politician has no salary and this record does
      if (salary && salary > 0 && !existing.salary_eur) {
        salaryUpdates.push(
          `UPDATE politicians SET salary_eur = ${salary}, updated_at = NOW() WHERE id = '${escapeSQL(existing.id)}';`
        );
        salaryEnriched++;
      }

      // Insert position
      const deptStr = entitat
        ? `${entitat}${departament ? ` (${departament})` : ""}`
        : departament;
      positionStatements.push(
        `INSERT INTO politician_positions (politician_id, position, department, start_date, end_date, salary_eur, source) VALUES ('${escapeSQL(existing.id)}', ${sqlStr(position)}, ${sqlStr(deptStr)}, NULL, NULL, ${sqlNum(salary)}, 'directius_publics') ON CONFLICT (politician_id, source, COALESCE(position,''), COALESCE(start_date, '1900-01-01')) DO NOTHING;`
      );
    } else {
      // New politician — insert
      newPoliticians++;

      const insertSQL = `INSERT INTO politicians (name, name_normalized, source, position, department, salary_eur, peer_group) VALUES (${sqlStr(fullName)}, ${sqlStr(nameNorm)}, 'directius_publics', ${sqlStr(position)}, ${sqlStr(entitat)}, ${sqlNum(salary)}, 'Directiu sector públic') ON CONFLICT (name_normalized, source) DO NOTHING RETURNING id;`;

      insertStatements.push(insertSQL);

      // We'll insert positions after the politicians are created
    }
  }

  console.log(`  Matched existing: ${matched}`);
  console.log(`  New politicians: ${newPoliticians}`);
  console.log(`  Salary enrichments: ${salaryEnriched}`);

  // Execute politician inserts
  if (insertStatements.length > 0) {
    console.log(`\n  Inserting ${insertStatements.length} new politicians...`);
    executeBatch(insertStatements);
  }

  // Execute salary updates
  if (salaryUpdates.length > 0) {
    console.log(`\n  Updating ${salaryUpdates.length} salaries...`);
    executeBatch(salaryUpdates);
  }

  // Now insert positions for new politicians (need to re-query to get their IDs)
  if (!DRY_RUN && newPoliticians > 0) {
    console.log(`\n  Re-querying to get new politician IDs for positions...`);
    const newRows = rows(
      `SELECT name_normalized, id FROM politicians WHERE source = 'directius_publics'`
    );
    const newMap = new Map<string, string>();
    for (const r of newRows) {
      newMap.set(r[0], r[1]);
    }

    for (const row of records) {
      if (!row.cognoms_i_nom) continue;
      const fullName = parseNameFromCognomsNom(row.cognoms_i_nom);
      const nameNorm = normalizeName(fullName);

      // Only for new politicians (not already matched)
      if (nameMap.has(nameNorm)) continue;

      const pid = newMap.get(nameNorm);
      if (!pid) continue;

      const salary = row.retribuci_fixa_anual_prevista
        ? parseFloat(row.retribuci_fixa_anual_prevista)
        : null;
      const position = row.denominaci_del_lloc || null;
      const entitat = row.entitat || null;
      const departament = row.departament || null;
      const deptStr = entitat
        ? `${entitat}${departament ? ` (${departament})` : ""}`
        : departament;

      positionStatements.push(
        `INSERT INTO politician_positions (politician_id, position, department, start_date, end_date, salary_eur, source) VALUES ('${escapeSQL(pid)}', ${sqlStr(position)}, ${sqlStr(deptStr)}, NULL, NULL, ${sqlNum(salary)}, 'directius_publics') ON CONFLICT (politician_id, source, COALESCE(position,''), COALESCE(start_date, '1900-01-01')) DO NOTHING;`
      );
    }
  }

  // Execute position inserts
  if (positionStatements.length > 0) {
    console.log(`\n  Inserting ${positionStatements.length} positions...`);
    executeBatch(positionStatements);
  }

  // Verification
  if (!DRY_RUN) {
    const totalNew = runSQL(
      "SELECT COUNT(*) FROM politicians WHERE source = 'directius_publics';"
    );
    const totalPos = runSQL(
      "SELECT COUNT(*) FROM politician_positions WHERE source = 'directius_publics';"
    );
    console.log(`\n  Verification:`);
    console.log(`    Politicians with source='directius_publics': ${totalNew}`);
    console.log(`    Positions with source='directius_publics': ${totalPos}`);
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main(): Promise<void> {
  console.log("=== Sync SODA Directius Públics (62n8-i8x7) ===");
  console.log(`  Dry run: ${DRY_RUN}`);
  console.log(`  Fetch only: ${FETCH_ONLY}`);

  const startTime = Date.now();

  const records = await fetchAllRecords();
  saveRawData(records);
  printSummary(records);
  upsertPoliticians(records);

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log(`\n=== Done in ${elapsed}s ===`);
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
