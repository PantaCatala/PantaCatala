/**
 * Menjometre BORME Data Sync Script
 *
 * Imports parsed BORME (Boletín Oficial del Registro Mercantil) data
 * from JSON files into Postgres via direct SQL (psql) for performance.
 *
 * Input: JSON files in data/borme/ directory, one per province.
 * Each file contains an array of company entries with actos (nombramientos,
 * ceses/dimisiones) and their associated administrators.
 *
 * Usage: npx tsx scripts/sync-borme.ts [--full | --resume | --dry-run | --skip-aggregation]
 */

import { execSync } from "child_process";
import { writeFileSync, unlinkSync, readFileSync, readdirSync, existsSync } from "fs";
import { tmpdir } from "os";
import { join, resolve } from "path";

// ============================================================
// Types
// ============================================================

interface BormeActos {
  [actoType: string]: {
    [role: string]: string[];
  };
}

interface BormeEntry {
  empresa: string;
  nif: string;
  provincia: string;
  actos: BormeActos;
  borme_id: string;
  borme_date: string;
}

// ============================================================
// Constants
// ============================================================

const SQL_BATCH = 5000;
const DB_CONTAINER = "supabase_db_Menjometre";
const DATA_DIR = resolve(__dirname, "../data/borme");

// ============================================================
// Helpers
// ============================================================

function slugify(name: string): string {
  return name
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Escape a string for SQL single-quoted literal */
function esc(val: string | null | undefined): string {
  if (val === null || val === undefined) return "NULL";
  return "'" + val.replace(/'/g, "''").replace(/\\/g, "\\\\") + "'";
}

function escNum(val: number | null | undefined): string {
  if (val === null || val === undefined) return "NULL";
  return String(val);
}

/** Run SQL via docker exec psql */
function runSQL(sql: string): string {
  try {
    const result = execSync(
      `docker exec -i ${DB_CONTAINER} psql -U postgres -t -A`,
      { input: sql, stdio: ["pipe", "pipe", "pipe"], maxBuffer: 50 * 1024 * 1024 }
    );
    return result.toString().trim();
  } catch (e: any) {
    const stderr = e.stderr?.toString().trim() || "";
    if (stderr && !stderr.includes("NOTICE")) {
      console.error(`  SQL error: ${stderr.substring(0, 200)}`);
    }
    return e.stdout?.toString().trim() || "";
  }
}

/** Run SQL from a temp file (for very large statements) */
function runSQLFile(sql: string): string {
  const tmpFile = join(tmpdir(), `menjometre_borme_${Date.now()}.sql`);
  try {
    writeFileSync(tmpFile, sql);
    const result = execSync(
      `cat "${tmpFile}" | docker exec -i ${DB_CONTAINER} psql -U postgres -t -A`,
      { stdio: ["pipe", "pipe", "pipe"], maxBuffer: 50 * 1024 * 1024 }
    );
    return result.toString().trim();
  } catch (e: any) {
    const stderr = e.stderr?.toString().trim() || "";
    if (stderr && !stderr.includes("NOTICE") && !stderr.includes("duplicate key")) {
      console.error(`  SQL file error: ${stderr.substring(0, 300)}`);
    }
    return e.stdout?.toString().trim() || "";
  } finally {
    try { unlinkSync(tmpFile); } catch {}
  }
}

/** Run SQL with a label and timing (aggregate-stats pattern) */
function runSQLLabeled(label: string, sql: string): string {
  const start = Date.now();
  try {
    const result = execSync(
      `docker exec -i ${DB_CONTAINER} psql -U postgres -t -A`,
      { input: sql, stdio: ["pipe", "pipe", "pipe"], maxBuffer: 50 * 1024 * 1024 }
    );
    const ms = Date.now() - start;
    const output = result.toString().trim();
    console.log(`  ${label} (${ms}ms)${output ? " -> " + output : ""}`);
    return output;
  } catch (e: any) {
    const ms = Date.now() - start;
    const stderr = e.stderr?.toString().trim().substring(0, 200) || e.message;
    console.warn(`  WARNING: ${label} failed (${ms}ms): ${stderr}`);
    return "";
  }
}

/**
 * Convert "GARCIA LOPEZ MARIA" -> "Maria Garcia Lopez"
 * Last word = first name, rest = surnames, title case
 */
function formatPersonName(raw: string): string {
  const parts = raw.trim().split(/\s+/);
  if (parts.length === 0) return raw;
  if (parts.length === 1) return titleCase(parts[0]);
  const firstName = parts[parts.length - 1];
  const surnames = parts.slice(0, -1);
  return [firstName, ...surnames].map(titleCase).join(" ");
}

function titleCase(word: string): string {
  if (!word) return word;
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

// ============================================================
// Schema creation
// ============================================================

function ensureSchema() {
  console.log("Ensuring BORME tables exist...");

  runSQL(`
    CREATE TABLE IF NOT EXISTS borme_companies (
      id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
      nif TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      slug TEXT NOT NULL,
      provincia TEXT,
      matched_entity_id UUID REFERENCES entities(id),
      matched_entity_slug TEXT,
      last_borme_id TEXT,
      last_borme_date DATE,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_borme_companies_nif ON borme_companies(nif);
    CREATE INDEX IF NOT EXISTS idx_borme_companies_slug ON borme_companies(slug);
    CREATE INDEX IF NOT EXISTS idx_borme_companies_matched ON borme_companies(matched_entity_slug) WHERE matched_entity_slug IS NOT NULL;
  `);

  runSQL(`
    CREATE TABLE IF NOT EXISTS borme_admin_spans (
      id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
      company_nif TEXT NOT NULL REFERENCES borme_companies(nif),
      person_name TEXT NOT NULL,
      person_name_display TEXT NOT NULL,
      role TEXT NOT NULL,
      date_start DATE NOT NULL,
      date_end DATE,
      borme_id_start TEXT NOT NULL,
      borme_id_end TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_borme_spans_company ON borme_admin_spans(company_nif);
    CREATE INDEX IF NOT EXISTS idx_borme_spans_person ON borme_admin_spans(person_name);
    CREATE INDEX IF NOT EXISTS idx_borme_spans_open ON borme_admin_spans(company_nif, person_name, role) WHERE date_end IS NULL;
  `);

  runSQL(`
    CREATE TABLE IF NOT EXISTS borme_person_summary (
      id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
      person_name TEXT NOT NULL,
      person_name_display TEXT NOT NULL,
      total_companies INT DEFAULT 0,
      active_companies INT DEFAULT 0,
      total_roles INT DEFAULT 0,
      active_roles INT DEFAULT 0,
      first_seen DATE,
      last_seen DATE,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      UNIQUE(person_name)
    );

    CREATE INDEX IF NOT EXISTS idx_borme_person_name ON borme_person_summary(person_name);
  `);

  // Add BORME columns to entities if missing
  runSQL(`
    DO $$ BEGIN
      ALTER TABLE entities ADD COLUMN IF NOT EXISTS has_borme_data BOOLEAN DEFAULT FALSE;
      ALTER TABLE entities ADD COLUMN IF NOT EXISTS borme_admin_count INT DEFAULT 0;
    END $$;
  `);

  // Track imported files
  runSQL(`
    CREATE TABLE IF NOT EXISTS borme_import_log (
      file_name TEXT PRIMARY KEY,
      entries_count INT,
      imported_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  console.log("  Schema ready.\n");
}

// ============================================================
// Data loading
// ============================================================

function loadJsonFiles(): { filename: string; entries: BormeEntry[] }[] {
  if (!existsSync(DATA_DIR)) {
    console.error(`Data directory not found: ${DATA_DIR}`);
    console.error("Create data/borme/ and place JSON files there.");
    process.exit(1);
  }

  const files = readdirSync(DATA_DIR)
    .filter(f => f.endsWith(".json"))
    .sort();

  if (files.length === 0) {
    console.error(`No JSON files found in ${DATA_DIR}`);
    process.exit(1);
  }

  const result: { filename: string; entries: BormeEntry[] }[] = [];
  for (const file of files) {
    const filePath = join(DATA_DIR, file);
    const raw = readFileSync(filePath, "utf-8");
    const entries = JSON.parse(raw) as BormeEntry[];
    result.push({ filename: file, entries });
  }

  return result;
}

function getImportedFiles(): Set<string> {
  const raw = runSQL("SELECT file_name FROM borme_import_log;");
  if (!raw) return new Set();
  return new Set(raw.split("\n").map(s => s.trim()).filter(Boolean));
}

// ============================================================
// Upsert companies
// ============================================================

function upsertCompanies(entries: BormeEntry[]): number {
  const companyMap = new Map<string, {
    nif: string;
    name: string;
    slug: string;
    provincia: string;
    last_borme_id: string;
    last_borme_date: string;
  }>();

  for (const entry of entries) {
    if (!entry.nif || !entry.empresa) continue;
    const nif = entry.nif.trim().toUpperCase();
    const existing = companyMap.get(nif);
    // Keep latest borme_date per company
    if (!existing || entry.borme_date > existing.last_borme_date) {
      companyMap.set(nif, {
        nif,
        name: entry.empresa.trim(),
        slug: slugify(entry.empresa),
        provincia: entry.provincia || "",
        last_borme_id: entry.borme_id,
        last_borme_date: entry.borme_date,
      });
    }
  }

  const companies = Array.from(companyMap.values());
  if (companies.length === 0) return 0;

  for (let i = 0; i < companies.length; i += SQL_BATCH) {
    const chunk = companies.slice(i, i + SQL_BATCH);
    const values = chunk.map(c =>
      `(${esc(c.nif)}, ${esc(c.name)}, ${esc(c.slug)}, ${esc(c.provincia)}, ` +
      `${esc(c.last_borme_id)}, ${esc(c.last_borme_date)})`
    ).join(",\n");

    const sql = `
      INSERT INTO borme_companies (nif, name, slug, provincia, last_borme_id, last_borme_date)
      VALUES ${values}
      ON CONFLICT (nif) DO UPDATE SET
        name = EXCLUDED.name,
        slug = EXCLUDED.slug,
        provincia = EXCLUDED.provincia,
        last_borme_id = CASE WHEN EXCLUDED.last_borme_date > borme_companies.last_borme_date
          THEN EXCLUDED.last_borme_id ELSE borme_companies.last_borme_id END,
        last_borme_date = GREATEST(borme_companies.last_borme_date, EXCLUDED.last_borme_date),
        updated_at = NOW();
    `;
    runSQLFile(sql);
  }

  return companies.length;
}

// ============================================================
// Process admin spans (nombramientos + ceses)
// ============================================================

interface SpanInsert {
  company_nif: string;
  person_name: string;
  person_name_display: string;
  role: string;
  date_start: string;
  borme_id_start: string;
}

interface CeseUpdate {
  company_nif: string;
  person_name: string;
  role: string;
  date_end: string;
  borme_id_end: string;
}

function processAdminSpans(entries: BormeEntry[]): { inserted: number; closed: number } {
  const nombramientos: SpanInsert[] = [];
  const ceses: CeseUpdate[] = [];

  for (const entry of entries) {
    if (!entry.nif || !entry.actos) continue;
    const nif = entry.nif.trim().toUpperCase();

    for (const [actoType, roles] of Object.entries(entry.actos)) {
      const isNombramiento = /nombr/i.test(actoType);
      const isCese = /ces|dimis/i.test(actoType);

      if (!isNombramiento && !isCese) continue;

      for (const [role, persons] of Object.entries(roles)) {
        for (const personRaw of persons) {
          const personName = personRaw.trim().toUpperCase();
          if (!personName) continue;
          const personDisplay = formatPersonName(personRaw);

          if (isNombramiento) {
            nombramientos.push({
              company_nif: nif,
              person_name: personName,
              person_name_display: personDisplay,
              role: role.trim(),
              date_start: entry.borme_date,
              borme_id_start: entry.borme_id,
            });
          }

          if (isCese) {
            ceses.push({
              company_nif: nif,
              person_name: personName,
              role: role.trim(),
              date_end: entry.borme_date,
              borme_id_end: entry.borme_id,
            });
          }
        }
      }
    }
  }

  // Process ceses first: close the most recent open span
  let closedCount = 0;
  for (const cese of ceses) {
    const result = runSQL(`
      UPDATE borme_admin_spans SET
        date_end = ${esc(cese.date_end)},
        borme_id_end = ${esc(cese.borme_id_end)},
        updated_at = NOW()
      WHERE id = (
        SELECT id FROM borme_admin_spans
        WHERE company_nif = ${esc(cese.company_nif)}
          AND person_name = ${esc(cese.person_name)}
          AND role = ${esc(cese.role)}
          AND date_end IS NULL
        ORDER BY date_start DESC
        LIMIT 1
      );
    `);
    // Check if row was updated (result contains "UPDATE N")
    const match = result.match(/UPDATE (\d+)/);
    if (match && parseInt(match[1]) > 0) closedCount++;
  }

  // Insert nombramientos
  let insertedCount = 0;
  if (nombramientos.length > 0) {
    for (let i = 0; i < nombramientos.length; i += SQL_BATCH) {
      const chunk = nombramientos.slice(i, i + SQL_BATCH);
      const values = chunk.map(n =>
        `(${esc(n.company_nif)}, ${esc(n.person_name)}, ${esc(n.person_name_display)}, ` +
        `${esc(n.role)}, ${esc(n.date_start)}, ${esc(n.borme_id_start)})`
      ).join(",\n");

      const sql = `
        INSERT INTO borme_admin_spans
          (company_nif, person_name, person_name_display, role, date_start, borme_id_start)
        VALUES ${values};
      `;
      runSQLFile(sql);
      insertedCount += chunk.length;
    }
  }

  return { inserted: insertedCount, closed: closedCount };
}

// ============================================================
// Entity matching
// ============================================================

function matchEntities(): number {
  console.log("  Matching BORME companies to entities via CIF...");
  const result = runSQL(`
    UPDATE borme_companies bc SET
      matched_entity_id = e.id,
      matched_entity_slug = e.slug
    FROM entities e
    WHERE e.cif = bc.nif
      AND bc.matched_entity_id IS NULL;
  `);
  const match = result.match(/UPDATE (\d+)/);
  return match ? parseInt(match[1]) : 0;
}

// ============================================================
// Aggregation
// ============================================================

function runAggregation() {
  console.log("\n=== Aggregating BORME data ===");

  // Populate borme_person_summary
  console.log("\nStep 1: Populating person summary...");
  runSQLLabeled("Truncate person summary", "TRUNCATE borme_person_summary;");
  runSQLLabeled("Insert person summary", `
    INSERT INTO borme_person_summary (person_name, person_name_display,
      total_companies, active_companies, total_roles, active_roles,
      first_seen, last_seen)
    SELECT
      s.person_name,
      (ARRAY_AGG(s.person_name_display ORDER BY s.date_start DESC))[1] AS person_name_display,
      COUNT(DISTINCT s.company_nif) AS total_companies,
      COUNT(DISTINCT s.company_nif) FILTER (WHERE s.date_end IS NULL) AS active_companies,
      COUNT(*) AS total_roles,
      COUNT(*) FILTER (WHERE s.date_end IS NULL) AS active_roles,
      MIN(s.date_start) AS first_seen,
      MAX(COALESCE(s.date_end, s.date_start)) AS last_seen
    FROM borme_admin_spans s
    GROUP BY s.person_name
    ON CONFLICT (person_name) DO UPDATE SET
      person_name_display = EXCLUDED.person_name_display,
      total_companies = EXCLUDED.total_companies,
      active_companies = EXCLUDED.active_companies,
      total_roles = EXCLUDED.total_roles,
      active_roles = EXCLUDED.active_roles,
      first_seen = EXCLUDED.first_seen,
      last_seen = EXCLUDED.last_seen,
      updated_at = NOW();
  `);

  // Update entities with BORME data
  console.log("\nStep 2: Updating entities with BORME data...");
  runSQLLabeled("Reset BORME flags", `
    UPDATE entities SET has_borme_data = FALSE, borme_admin_count = 0
    WHERE has_borme_data = TRUE;
  `);
  runSQLLabeled("Set has_borme_data + admin count", `
    UPDATE entities e SET
      has_borme_data = TRUE,
      borme_admin_count = sub.admin_count
    FROM (
      SELECT bc.matched_entity_id,
        COUNT(DISTINCT s.person_name) FILTER (WHERE s.date_end IS NULL) AS admin_count
      FROM borme_companies bc
      JOIN borme_admin_spans s ON s.company_nif = bc.nif
      WHERE bc.matched_entity_id IS NOT NULL
      GROUP BY bc.matched_entity_id
    ) sub
    WHERE e.id = sub.matched_entity_id;
  `);

  // Summary stats
  console.log("\nStep 3: Summary stats...");
  runSQLLabeled("Total BORME companies", "SELECT COUNT(*) FROM borme_companies;");
  runSQLLabeled("Matched to entities", "SELECT COUNT(*) FROM borme_companies WHERE matched_entity_id IS NOT NULL;");
  runSQLLabeled("Total admin spans", "SELECT COUNT(*) FROM borme_admin_spans;");
  runSQLLabeled("Open admin spans", "SELECT COUNT(*) FROM borme_admin_spans WHERE date_end IS NULL;");
  runSQLLabeled("Unique persons", "SELECT COUNT(*) FROM borme_person_summary;");
  runSQLLabeled("Entities with BORME data", "SELECT COUNT(*) FROM entities WHERE has_borme_data = TRUE;");

  console.log("  Aggregation complete.");
}

// ============================================================
// Main
// ============================================================

async function main() {
  const args = process.argv.slice(2);
  const isDryRun = args.includes("--dry-run");
  const isFull = args.includes("--full");
  const skipAggregation = args.includes("--skip-aggregation");

  console.log("=== Menjometre BORME Data Sync (SQL mode) ===");
  console.log(`Source: JSON files in ${DATA_DIR}`);
  console.log(`Mode: ${isDryRun ? "dry-run" : isFull ? "full" : "resume"}`);
  console.log(`SQL batch size: ${SQL_BATCH}`);

  // Load files
  const files = loadJsonFiles();
  const totalEntries = files.reduce((sum, f) => sum + f.entries.length, 0);
  console.log(`\nFound ${files.length} JSON file(s) with ${totalEntries.toLocaleString()} total entries`);

  if (isDryRun) {
    console.log("\n=== DRY RUN: Sample data ===");
    for (const { filename, entries } of files) {
      console.log(`\n  File: ${filename} (${entries.length} entries)`);
      for (const entry of entries.slice(0, 3)) {
        const actoTypes = Object.keys(entry.actos || {}).join(", ");
        const totalPersons = Object.values(entry.actos || {}).reduce((sum, roles) =>
          sum + Object.values(roles).reduce((s, persons) => s + persons.length, 0), 0);
        console.log(`    ${entry.borme_date} | ${entry.nif} | ${entry.empresa.substring(0, 40)} | ${actoTypes} (${totalPersons} persons)`);
      }
    }
    console.log("\nDry run complete. No data written.");
    return;
  }

  // Ensure schema
  ensureSchema();

  // Determine which files to process
  let filesToProcess = files;
  if (!isFull) {
    const imported = getImportedFiles();
    filesToProcess = files.filter(f => !imported.has(f.filename));
    if (filesToProcess.length === 0) {
      console.log("All files already imported. Use --full to reimport.");
      if (!skipAggregation) runAggregation();
      return;
    }
    console.log(`Resuming: ${filesToProcess.length} file(s) remaining (${files.length - filesToProcess.length} already imported)`);
  } else {
    // Full mode: wipe existing data
    console.log("Full mode: clearing existing BORME data...");
    runSQL("TRUNCATE borme_admin_spans CASCADE;");
    runSQL("TRUNCATE borme_companies CASCADE;");
    runSQL("TRUNCATE borme_person_summary;");
    runSQL("TRUNCATE borme_import_log;");
  }

  const startTime = Date.now();
  let totalCompanies = 0;
  let totalInserted = 0;
  let totalClosed = 0;
  let filesProcessed = 0;

  for (const { filename, entries } of filesToProcess) {
    const elapsed = ((Date.now() - startTime) / 1000).toFixed(0);
    filesProcessed++;
    console.log(`\n[${filesProcessed}/${filesToProcess.length}] ${filename} (${entries.length} entries) [${elapsed}s]`);

    // Upsert companies
    const companyCount = upsertCompanies(entries);
    totalCompanies += companyCount;
    console.log(`  Upserted ${companyCount} companies`);

    // Process admin spans
    const { inserted, closed } = processAdminSpans(entries);
    totalInserted += inserted;
    totalClosed += closed;
    console.log(`  Spans: ${inserted} created, ${closed} closed`);

    // Log imported file
    runSQL(`
      INSERT INTO borme_import_log (file_name, entries_count)
      VALUES (${esc(filename)}, ${escNum(entries.length)})
      ON CONFLICT (file_name) DO UPDATE SET
        entries_count = EXCLUDED.entries_count,
        imported_at = NOW();
    `);
  }

  // Match entities
  console.log("\n=== Matching entities ===");
  const matched = matchEntities();
  console.log(`  Matched ${matched} companies to entities`);

  // Aggregation
  if (!skipAggregation) {
    runAggregation();
  } else {
    console.log("\n=== Skipping aggregation (--skip-aggregation) ===");
  }

  // Summary
  const totalElapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log("\n=== Sync Summary ===");
  console.log(`Files processed: ${filesProcessed}`);
  console.log(`Companies upserted: ${totalCompanies.toLocaleString()}`);
  console.log(`Admin spans created: ${totalInserted.toLocaleString()}`);
  console.log(`Admin spans closed: ${totalClosed.toLocaleString()}`);
  console.log(`Entities matched: ${matched}`);
  console.log(`Time: ${totalElapsed}s`);
  console.log("Status: COMPLETED");

  // Verify
  const finalCompanies = runSQL("SELECT COUNT(*) FROM borme_companies;");
  const finalSpans = runSQL("SELECT COUNT(*) FROM borme_admin_spans;");
  console.log(`\nBORME companies in DB: ${parseInt(finalCompanies).toLocaleString()}`);
  console.log(`Admin spans in DB: ${parseInt(finalSpans).toLocaleString()}`);
}

main();
