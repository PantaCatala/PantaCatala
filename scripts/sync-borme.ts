/**
 * Menjometre BORME Data Sync Script
 *
 * Imports parsed BORME (Boletín Oficial del Registro Mercantil) data
 * from JSON files into Postgres via direct SQL (psql) for performance.
 *
 * IMPORTANT: BORME Section A PDFs do NOT contain NIF/CIF.
 * This script resolves NIF by matching BORME company names to entities
 * via slug. Only companies that match an entity with CIF are imported.
 * NIF is ALWAYS the UID for borme_companies.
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
  nif: string | null;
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

/** Run SQL with a label and timing */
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

// Common Spanish/Catalan first names for detecting the surname→firstname boundary
// BORME format: "SURNAME1 SURNAME2 FIRSTNAME [SECONDNAME]"
const FIRST_NAMES = new Set([
  "ABEL","ADAM","ADELA","ADRIAN","AGUSTI","AIDA","AINOA","ALBA","ALBERT","ALBERTO",
  "ALEIX","ALEJANDRA","ALEJANDRO","ALEX","ALFONSO","ALFREDO","ALICIA","ALMA","ALVARO",
  "AMADOR","AMALIA","ANA","ANDREA","ANDRES","ANDREU","ANGEL","ANGELA","ANGELS",
  "ANNA","ANTONIO","ARACELI","ARIADNA","ARITZ","ARNAU","ARTURO","ASUNCION","AURORA",
  "BEATRIZ","BELEN","BENJAMIN","BERTA","BLANCA","BORJA","BRUNO","CAMILA","CARLOS",
  "CARMEN","CAROLINA","CARLA","CATALINA","CECILIA","CESAR","CLARA","CLAUDIA","CONCEPCION",
  "CONSUELO","CRISTIAN","CRISTINA","DANIEL","DANIELA","DARIO","DAVID","DIANA","DIEGO",
  "DOLORES","DOLORS","DOMINGO","EDGAR","EDUARDO","ELENA","ELISA","ELISABET","ELVIRA",
  "EMILIA","EMILIO","EMMA","ENRIC","ENRIQUE","ERIC","ERNEST","ESPERANZA","ESTEBAN",
  "ESTER","ESTHER","ESTRELLA","EVA","FATIMA","FELIPE","FELIX","FERMIN","FERNANDO",
  "FERRAN","FLORA","FRANCESC","FRANCISCA","FRANCISCO","GABRIEL","GEMA","GEMMA","GERARD",
  "GERMAN","GLORIA","GONZALO","GREGORIO","GUILLERMO","GUSTAVO","HECTOR","HELENA",
  "HUGO","IGNACIO","IGNASI","IKER","INES","INMACULADA","IRENE","IRIS","ISABEL","ISIDRO",
  "ISMAEL","IVAN","JACOBO","JAIME","JAUME","JAVIER","JESUS","JOAN","JOAQUIM","JOAQUIN",
  "JORGE","JORDI","JOSE","JOSEFA","JOSEFINA","JOSEP","JUAN","JULIA","JULIAN","JULIO",
  "LAURA","LEONOR","LIDIA","LLUIS","LOLA","LORENA","LORENZO","LOURDES","LUCIA","LUCIANA",
  "LUIS","LUISA","LUZ","MAGDALENA","MAITE","MANUELA","MAR","MARC","MARCEL","MARCELLO",
  "MARCOS","MARGARITA","MARIA","MARIANA","MARIO","MARTA","MARTIN","MATEO","MATIAS",
  "MAXIMO","MERCEDES","MERITXELL","MIGUEL","MIREIA","MIRIAM","MOISES","MONICA",
  "MONTSERRAT","NADIA","NATIVIDAD","NEREA","NEUS","NICOLAS","NIEVES","NOELIA","NURIA",
  "OLGA","ORIOL","OSCAR","PABLO","PALOMA","PATRICIA","PAU","PAULA","PEDRO","PERE",
  "PETER","PILAR","POL","PURIFICACION","RAFAEL","RAIMON","RAMON","RAQUEL","RAUL",
  "REBECA","RICARDO","RITA","ROBERTO","ROCIO","RODRIGO","ROGER","ROSA","ROSARIO",
  "RUBEN","RUTH","SALVADOR","SAMUEL","SANDRA","SANTIAGO","SARA","SEBASTIAN","SERGI",
  "SERGIO","SILVIA","SOFIA","SOLEDAD","SONIA","SUSANA","TERESA","TOMAS","VANESSA",
  "VERONICA","VICENTE","VICTOR","VICTORIA","VIRGINIA","XAVIER","YOLANDA",
]);

/**
 * Convert "GARCIA LOPEZ MARIA JESUS" -> "Maria Jesus Garcia Lopez"
 *
 * BORME names: SURNAME1 [SURNAME2] FIRSTNAME [SECONDNAME]
 * Strategy: scan from position 2 onward looking for the first known
 * first name — that's where the given-name part begins.
 * Falls back to "last word = first name" if no match found.
 */
function formatPersonName(raw: string): string {
  const parts = raw.trim().split(/\s+/);
  if (parts.length === 0) return raw;
  if (parts.length === 1) return titleCase(parts[0]);

  // Scan from index 1 (at least 1 surname) looking for the first-name boundary
  let firstNameIdx = -1;
  for (let i = 1; i < parts.length; i++) {
    if (FIRST_NAMES.has(parts[i])) {
      firstNameIdx = i;
      break;
    }
  }

  if (firstNameIdx === -1) {
    // Fallback: last word is first name
    firstNameIdx = parts.length - 1;
  }

  const surnames = parts.slice(0, firstNameIdx);
  const firstNames = parts.slice(firstNameIdx);
  return [...firstNames, ...surnames].map(titleCase).join(" ");
}

function titleCase(word: string): string {
  if (!word) return word;
  // Lowercase particles
  const lower = word.toLowerCase();
  if (["de", "del", "la", "las", "los", "el", "i", "y", "e"].includes(lower)) {
    return lower;
  }
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

// ============================================================
// Entity lookup: slug -> CIF mapping
// ============================================================

/** Load all entities with CIF into a slug->CIF+ID map */
function loadEntityCifMap(): Map<string, { cif: string; id: string; slug: string }> {
  console.log("  Loading entity CIF map...");
  const raw = runSQL(`
    SELECT slug, cif, id FROM entities
    WHERE cif IS NOT NULL AND cif != ''
    ORDER BY slug;
  `);
  const map = new Map<string, { cif: string; id: string; slug: string }>();
  if (!raw) return map;
  for (const line of raw.split("\n")) {
    const [slug, cif, id] = line.split("|");
    if (slug && cif && id) {
      map.set(slug.trim(), { cif: cif.trim(), id: id.trim(), slug: slug.trim() });
    }
  }
  console.log(`  Loaded ${map.size.toLocaleString()} entities with CIF`);
  return map;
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
// Upsert companies (by NIF, resolved from entity CIF)
// ============================================================

function upsertCompanies(
  entries: BormeEntry[],
  entityCifMap: Map<string, { cif: string; id: string; slug: string }>
): { upserted: number; skipped: number } {
  const companyMap = new Map<string, {
    nif: string;
    slug: string;
    name: string;
    provincia: string;
    matched_entity_id: string;
    matched_entity_slug: string;
    last_borme_id: string;
    last_borme_date: string;
  }>();

  let skipped = 0;

  for (const entry of entries) {
    if (!entry.empresa) continue;
    const slug = slugify(entry.empresa);

    // Resolve NIF from entity CIF map
    const entity = entityCifMap.get(slug);
    if (!entity) {
      skipped++;
      continue; // Skip companies we can't match to an entity with CIF
    }

    const nif = entity.cif;
    const existing = companyMap.get(nif);
    // Keep latest borme_date per company
    if (!existing || entry.borme_date > existing.last_borme_date) {
      companyMap.set(nif, {
        nif,
        slug,
        name: entry.empresa.trim(),
        provincia: entry.provincia || "",
        matched_entity_id: entity.id,
        matched_entity_slug: entity.slug,
        last_borme_id: entry.borme_id,
        last_borme_date: entry.borme_date,
      });
    }
  }

  const companies = Array.from(companyMap.values());
  if (companies.length === 0) return { upserted: 0, skipped };

  for (let i = 0; i < companies.length; i += SQL_BATCH) {
    const chunk = companies.slice(i, i + SQL_BATCH);
    const values = chunk.map(c =>
      `(${esc(c.nif)}, ${esc(c.slug)}, ${esc(c.name)}, ${esc(c.provincia)}, ` +
      `${esc(c.matched_entity_id)}::UUID, ${esc(c.matched_entity_slug)}, ` +
      `${esc(c.last_borme_id)}, ${esc(c.last_borme_date)})`
    ).join(",\n");

    const sql = `
      INSERT INTO borme_companies (nif, slug, name, provincia, matched_entity_id, matched_entity_slug, last_borme_id, last_borme_date)
      VALUES ${values}
      ON CONFLICT (nif) DO UPDATE SET
        name = EXCLUDED.name,
        slug = EXCLUDED.slug,
        provincia = EXCLUDED.provincia,
        matched_entity_id = EXCLUDED.matched_entity_id,
        matched_entity_slug = EXCLUDED.matched_entity_slug,
        last_borme_id = CASE WHEN EXCLUDED.last_borme_date > borme_companies.last_borme_date
          THEN EXCLUDED.last_borme_id ELSE borme_companies.last_borme_id END,
        last_borme_date = GREATEST(borme_companies.last_borme_date, EXCLUDED.last_borme_date),
        updated_at = NOW();
    `;
    runSQLFile(sql);
  }

  return { upserted: companies.length, skipped };
}

// ============================================================
// Process admin spans (nombramientos + ceses/revocaciones)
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

function processAdminSpans(
  entries: BormeEntry[],
  entityCifMap: Map<string, { cif: string; id: string; slug: string }>
): { inserted: number; closed: number; skipped: number } {
  const nombramientos: SpanInsert[] = [];
  const ceses: CeseUpdate[] = [];
  let skipped = 0;

  for (const entry of entries) {
    if (!entry.empresa || !entry.actos) continue;
    const slug = slugify(entry.empresa);

    // Resolve NIF from entity CIF map
    const entity = entityCifMap.get(slug);
    if (!entity) {
      skipped++;
      continue; // Skip companies without matched NIF
    }

    const nif = entity.cif;

    for (const [actoType, roles] of Object.entries(entry.actos)) {
      const isNombramiento = /nombr/i.test(actoType) || /constituc/i.test(actoType);
      const isCese = /ces|dimis|revocac|cancelac/i.test(actoType);

      if (!isNombramiento && !isCese) continue;

      for (const [role, persons] of Object.entries(roles)) {
        // Skip meta keys
        if (role.startsWith("_")) continue;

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
  if (ceses.length > 0) {
    for (let i = 0; i < ceses.length; i += SQL_BATCH) {
      const chunk = ceses.slice(i, i + SQL_BATCH);
      const values = chunk.map((c, idx) =>
        `(${idx}, ${esc(c.company_nif)}, ${esc(c.person_name)}, ${esc(c.role)}, ${esc(c.date_end)}, ${esc(c.borme_id_end)})`
      ).join(",\n");

      const sql = `
        WITH cese_data(idx, c_nif, p_name, p_role, d_end, b_end) AS (
          VALUES ${values}
        ),
        targets AS (
          SELECT DISTINCT ON (cd.idx) cd.idx, bas.id AS span_id, cd.d_end, cd.b_end
          FROM cese_data cd
          JOIN borme_admin_spans bas
            ON bas.company_nif = cd.c_nif
            AND bas.person_name = cd.p_name
            AND bas.role = cd.p_role
            AND bas.date_end IS NULL
          ORDER BY cd.idx, bas.date_start DESC
        ),
        updated AS (
          UPDATE borme_admin_spans bas SET
            date_end = t.d_end::DATE,
            borme_id_end = t.b_end,
            updated_at = NOW()
          FROM targets t
          WHERE bas.id = t.span_id
          RETURNING bas.id
        )
        SELECT COUNT(*) FROM updated;
      `;
      const result = runSQLFile(sql);
      closedCount += parseInt(result) || 0;
    }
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

  return { inserted: insertedCount, closed: closedCount, skipped };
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

  // Load entity CIF map (needed for NIF resolution)
  const entityCifMap = loadEntityCifMap();

  // Load files
  const files = loadJsonFiles();
  const totalEntries = files.reduce((sum, f) => sum + f.entries.length, 0);
  console.log(`\nFound ${files.length} JSON file(s) with ${totalEntries.toLocaleString()} total entries`);

  if (isDryRun) {
    console.log("\n=== DRY RUN: Sample data ===");
    let matchCount = 0;
    let noMatchCount = 0;
    for (const { filename, entries } of files) {
      for (const entry of entries) {
        const slug = slugify(entry.empresa);
        if (entityCifMap.has(slug)) matchCount++;
        else noMatchCount++;
      }
      console.log(`  ${filename}: ${entries.length} entries`);
    }
    console.log(`\n  Matchable to entities: ${matchCount} (${(matchCount / totalEntries * 100).toFixed(1)}%)`);
    console.log(`  Unmatched (will be skipped): ${noMatchCount}`);
    console.log("\nDry run complete. No data written.");
    return;
  }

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
  let totalSkipped = 0;
  let totalInserted = 0;
  let totalClosed = 0;
  let filesProcessed = 0;

  for (const { filename, entries } of filesToProcess) {
    const elapsed = ((Date.now() - startTime) / 1000).toFixed(0);
    filesProcessed++;
    console.log(`\n[${filesProcessed}/${filesToProcess.length}] ${filename} (${entries.length} entries) [${elapsed}s]`);

    // Upsert companies (only those matching entities with CIF)
    const { upserted, skipped: companySkipped } = upsertCompanies(entries, entityCifMap);
    totalCompanies += upserted;
    totalSkipped += companySkipped;
    console.log(`  Companies: ${upserted} upserted, ${companySkipped} skipped (no entity match)`);

    // Process admin spans
    const { inserted, closed, skipped: spanSkipped } = processAdminSpans(entries, entityCifMap);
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
  console.log(`Companies skipped (no entity match): ${totalSkipped.toLocaleString()}`);
  console.log(`Admin spans created: ${totalInserted.toLocaleString()}`);
  console.log(`Admin spans closed: ${totalClosed.toLocaleString()}`);
  console.log(`Time: ${totalElapsed}s`);
  console.log("Status: COMPLETED");

  // Verify
  const finalCompanies = runSQL("SELECT COUNT(*) FROM borme_companies;");
  const finalSpans = runSQL("SELECT COUNT(*) FROM borme_admin_spans;");
  const bormeEntities = runSQL("SELECT COUNT(*) FROM entities WHERE has_borme_data = TRUE;");
  console.log(`\nBORME companies in DB: ${parseInt(finalCompanies).toLocaleString()}`);
  console.log(`Admin spans in DB: ${parseInt(finalSpans).toLocaleString()}`);
  console.log(`Entities with BORME data: ${parseInt(bormeEntities).toLocaleString()}`);
}

main();
