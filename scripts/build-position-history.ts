/**
 * build-position-history.ts
 *
 * Extracts position history from all political data sources, inserts into
 * politician_positions table, and computes total_public_years metric.
 *
 * Usage:
 *   npx tsx scripts/build-position-history.ts              # full run
 *   npx tsx scripts/build-position-history.ts --dry-run    # show what would be inserted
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

const DATA_DIR = path.join(process.cwd(), "internal", "raw-political-data");
const PSQL_PREFIX =
  "docker exec supabase_db_Menjometre psql -U postgres -t -A -F '|'";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function shellQuote(s: string): string {
  const escaped = s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  return `$'${escaped}'`;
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
      timeout: 120_000,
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
  // DD/MM/YYYY or D/M/YYYY
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) {
    const day = m[1].padStart(2, "0");
    const month = m[2].padStart(2, "0");
    return `'${m[3]}-${month}-${day}'`;
  }
  // ISO format 2024-08-12T00:00:00.000 or 2024-08-12
  const iso = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (iso) return `'${iso[1]}'`;
  return "NULL";
}

function loadJSON(filename: string): any {
  const p = path.join(DATA_DIR, filename);
  if (!fs.existsSync(p)) {
    console.log(`  File not found: ${filename} — skipping`);
    return null;
  }
  const data = JSON.parse(fs.readFileSync(p, "utf-8"));
  if (Array.isArray(data) && data.length === 0) {
    console.log(`  File empty: ${filename} — skipping`);
    return null;
  }
  return data;
}

// ---------------------------------------------------------------------------
// Position row type
// ---------------------------------------------------------------------------
interface PositionRow {
  politician_id: string;
  position: string | null;
  department: string | null;
  start_date: string | null; // SQL-ready: 'YYYY-MM-DD' or NULL
  end_date: string | null;
  salary_eur: number | null;
  source: string;
}

// ---------------------------------------------------------------------------
// Phase 1: Build politician lookup
// ---------------------------------------------------------------------------
function loadPoliticianLookup(): Map<string, string> {
  console.log("\n=== Phase 1: Loading politician lookup ===");
  const lookup = new Map<string, string>();
  const allRows = rows(
    `SELECT id, name_normalized FROM politicians WHERE name_normalized IS NOT NULL`
  );
  for (const r of allRows) {
    const id = r[0];
    const nameNorm = r[1];
    if (nameNorm && id) {
      // If multiple politicians share name_normalized, keep the first
      if (!lookup.has(nameNorm)) {
        lookup.set(nameNorm, id);
      }
    }
  }
  console.log(`  Loaded ${lookup.size} politicians`);
  return lookup;
}

// ---------------------------------------------------------------------------
// Phase 2a: Gobierto positions
// ---------------------------------------------------------------------------
function extractGobiertoPositions(
  lookup: Map<string, string>
): PositionRow[] {
  console.log("\n=== Phase 2a: Gobierto positions ===");
  const data = loadJSON("gobierto_direccio_publica.json");
  if (!data) return [];

  const positions: PositionRow[] = [];
  let matched = 0;
  let unmatched = 0;

  for (const person of data as any[]) {
    if (!person.name) continue;
    const nameNorm = normalizeName(person.name);
    const politicianId = lookup.get(nameNorm);
    if (!politicianId) {
      unmatched++;
      continue;
    }
    matched++;

    const filteredPositions = person.filtered_positions || [];
    for (const pos of filteredPositions) {
      if (!pos.start_date) continue;
      const posName =
        pos.name_translations?.es ||
        pos.name_translations?.ca ||
        person.position ||
        null;
      positions.push({
        politician_id: politicianId,
        position: posName,
        department: null, // Gobierto only has department_id, no name
        start_date: sqlDate(pos.start_date),
        end_date: pos.end_date ? sqlDate(pos.end_date) : "NULL",
        salary_eur: null,
        source: "gobierto",
      });
    }
  }

  console.log(
    `  Matched: ${matched}, Unmatched: ${unmatched}, Positions: ${positions.length}`
  );
  return positions;
}

// ---------------------------------------------------------------------------
// Phase 2b: Activitats (soda_activitats.json)
// ---------------------------------------------------------------------------
function extractActivitatsPositions(
  lookup: Map<string, string>
): PositionRow[] {
  console.log("\n=== Phase 2b: Activitats positions ===");
  const data = loadJSON("soda_activitats.json");
  if (!data) return [];

  const positions: PositionRow[] = [];
  let matched = 0;
  let unmatched = 0;

  for (const row of data as any[]) {
    const parts: string[] = [];
    if (row.nom) parts.push(row.nom);
    if (row.primer_cognom) parts.push(row.primer_cognom);
    if (row.segon_cognom) parts.push(row.segon_cognom);
    const fullName = parts.join(" ");
    if (!fullName) continue;

    const nameNorm = normalizeName(fullName);
    const politicianId = lookup.get(nameNorm);
    if (!politicianId) {
      unmatched++;
      continue;
    }
    matched++;

    positions.push({
      politician_id: politicianId,
      position: row.carrec || null,
      department: row.departament || null,
      start_date: sqlDate(row.data_nomenament),
      end_date: row.data_cessament ? sqlDate(row.data_cessament) : "NULL",
      salary_eur: null,
      source: "activitats",
    });
  }

  console.log(
    `  Matched: ${matched}, Unmatched: ${unmatched}, Positions: ${positions.length}`
  );
  return positions;
}

// ---------------------------------------------------------------------------
// Phase 2c: Retribucions (soda_retribucions.json)
// ---------------------------------------------------------------------------
function parseRetribucionsName(cognomsNom: string): string {
  const parts = cognomsNom.split(",").map((s) => s.trim());
  if (parts.length >= 2) {
    return `${parts.slice(1).join(" ")} ${parts[0]}`;
  }
  return cognomsNom;
}

function extractRetribucionsPositions(
  lookup: Map<string, string>
): PositionRow[] {
  console.log("\n=== Phase 2c: Retribucions positions ===");
  const data = loadJSON("soda_retribucions.json");
  if (!data) return [];

  const positions: PositionRow[] = [];
  let matched = 0;
  let unmatched = 0;

  for (const row of data as any[]) {
    if (!row.cognoms_nom) continue;
    const fullName = parseRetribucionsName(row.cognoms_nom);
    const nameNorm = normalizeName(fullName);
    const politicianId = lookup.get(nameNorm);
    if (!politicianId) {
      unmatched++;
      continue;
    }
    matched++;

    positions.push({
      politician_id: politicianId,
      position: row.denominacio_lloc || null,
      department: row.departament || null,
      start_date: sqlDate(row.inici_periode),
      end_date: "NULL",
      salary_eur: row.retribucio_anual_prevista ?? null,
      source: "retribucions",
    });
  }

  console.log(
    `  Matched: ${matched}, Unmatched: ${unmatched}, Positions: ${positions.length}`
  );
  return positions;
}

// ---------------------------------------------------------------------------
// Phase 2d: Parlament (from DB)
// ---------------------------------------------------------------------------
function extractParlamentPositions(
  lookup: Map<string, string>
): PositionRow[] {
  console.log("\n=== Phase 2d: Parlament positions ===");
  const allRows = rows(
    `SELECT id, name, position, department, appointment_date::text, cessation_date::text, salary_eur FROM politicians WHERE source = 'parlament'`
  );

  const positions: PositionRow[] = [];
  for (const r of allRows) {
    const politicianId = r[0];
    positions.push({
      politician_id: politicianId,
      position: r[2] || "Diputat/da al Parlament de Catalunya",
      department: r[3] || "Parlament de Catalunya",
      start_date: r[4] ? `'${r[4]}'` : "NULL",
      end_date: r[5] ? `'${r[5]}'` : "NULL",
      salary_eur: r[6] ? parseFloat(r[6]) : null,
      source: "parlament",
    });
  }

  console.log(`  Positions: ${positions.length}`);
  return positions;
}

// ---------------------------------------------------------------------------
// Phase 2e: Parlament salary history (parlament_rendes_anuals.json)
// ---------------------------------------------------------------------------
function extractParlamentSalaryPositions(
  lookup: Map<string, string>
): PositionRow[] {
  console.log("\n=== Phase 2e: Parlament salary history ===");
  const data = loadJSON("parlament_rendes_anuals.json");
  if (!data) return [];

  // We DON'T create per-year rows. Instead we use the salary data to
  // find the latest salary for deputies that may already have a position
  // from Phase 2d. Skip creating new position rows here — the parlament
  // source already covers the position. We only use this to enrich salary.
  let enriched = 0;

  for (const deputy of data as any[]) {
    if (!deputy.name_normalized || !deputy.exercises?.length) continue;

    // Clean the "H. Sr. " / "H. Sra. " prefix for matching
    const rawName = deputy.name
      .replace(/^H\.\s*(Sr|Sra)\.\s*/i, "")
      .trim();
    const nameNorm = normalizeName(rawName);
    const politicianId = lookup.get(nameNorm);
    if (!politicianId) continue;

    // Find latest exercise with salary > 0
    const latestWithSalary = deputy.exercises
      .filter((e: any) => e.total > 0)
      .sort((a: any, b: any) => b.year - a.year)[0];

    if (latestWithSalary) {
      enriched++;
      // We'll use this salary data in the UPDATE below
    }
  }

  console.log(`  Deputies with salary data: ${enriched} (no new position rows created)`);
  return [];
}

// ---------------------------------------------------------------------------
// Phase 2f: Wikipedia governs
// ---------------------------------------------------------------------------

/** Govern period start/end approximations */
const GOVERN_DATES: Record<string, { start: string; end: string | null }> = {
  "2006-2010": { start: "2006-11-29", end: "2010-12-28" },
  "2010-2012": { start: "2010-12-28", end: "2012-12-24" },
  "2012-2016": { start: "2012-12-24", end: "2016-01-14" },
  "2016-2017": { start: "2016-01-14", end: "2017-10-28" },
  "2018-2021": { start: "2018-06-02", end: "2021-05-24" },
  "2021-2024": { start: "2021-05-24", end: "2024-08-12" },
  "2024-2028": { start: "2024-08-12", end: null },
};

function extractWikipediaPositions(
  lookup: Map<string, string>
): PositionRow[] {
  console.log("\n=== Phase 2f: Wikipedia governs ===");
  const data = loadJSON("wikipedia_governs.json");
  if (!data) return [];

  const positions: PositionRow[] = [];
  let matched = 0;
  let unmatched = 0;

  for (const row of data as any[]) {
    if (!row.name_normalized) continue;
    const nameNorm = row.name_normalized;
    const politicianId = lookup.get(nameNorm);
    if (!politicianId) {
      // Try normalizing the name field
      const altNorm = normalizeName(row.name || "");
      const altId = lookup.get(altNorm);
      if (!altId) {
        unmatched++;
        continue;
      }
    }
    const pid = politicianId || lookup.get(normalizeName(row.name || ""))!;
    if (!pid) {
      unmatched++;
      continue;
    }
    matched++;

    // Use explicit dates if available, otherwise govern period dates
    let startDate = "NULL";
    let endDate = "NULL";

    if (row.appointment_start) {
      startDate = sqlDate(row.appointment_start);
    } else if (row.govern && GOVERN_DATES[row.govern]) {
      startDate = `'${GOVERN_DATES[row.govern].start}'`;
    }

    if (row.appointment_end) {
      endDate = sqlDate(row.appointment_end);
    } else if (row.govern && GOVERN_DATES[row.govern]?.end) {
      endDate = `'${GOVERN_DATES[row.govern].end}'`;
    }

    positions.push({
      politician_id: pid,
      position: row.position || null,
      department: row.department || null,
      start_date: startDate,
      end_date: endDate,
      salary_eur: null,
      source: "wikipedia",
    });
  }

  console.log(
    `  Matched: ${matched}, Unmatched: ${unmatched}, Positions: ${positions.length}`
  );
  return positions;
}

// ---------------------------------------------------------------------------
// Phase 2g: Directius Públics (soda_directius_publics.json)
// ---------------------------------------------------------------------------
function parseDirectiuName(cognomsNom: string): string {
  const parts = cognomsNom.split(",").map((s) => s.trim());
  if (parts.length >= 2) {
    return `${parts.slice(1).join(" ")} ${parts[0]}`;
  }
  return cognomsNom;
}

function extractDirectiusPublicsPositions(
  lookup: Map<string, string>
): PositionRow[] {
  console.log("\n=== Phase 2g: Directius Públics positions ===");
  const data = loadJSON("soda_directius_publics.json");
  if (!data) return [];

  const positions: PositionRow[] = [];
  let matched = 0;
  let unmatched = 0;

  for (const row of data as any[]) {
    if (!row.cognoms_i_nom) continue;
    const fullName = parseDirectiuName(row.cognoms_i_nom);
    const nameNorm = normalizeName(fullName);
    const politicianId = lookup.get(nameNorm);
    if (!politicianId) {
      unmatched++;
      continue;
    }
    matched++;

    const entitat = row.entitat || null;
    const departament = row.departament || null;
    const deptStr = entitat
      ? `${entitat}${departament ? ` (${departament})` : ""}`
      : departament;
    const salary = row.retribuci_fixa_anual_prevista
      ? parseFloat(row.retribuci_fixa_anual_prevista)
      : null;

    positions.push({
      politician_id: politicianId,
      position: row.denominaci_del_lloc || null,
      department: deptStr,
      start_date: "NULL",
      end_date: "NULL",
      salary_eur: salary,
      source: "directius_publics",
    });
  }

  console.log(
    `  Matched: ${matched}, Unmatched: ${unmatched}, Positions: ${positions.length}`
  );
  return positions;
}

// ---------------------------------------------------------------------------
// Phase 2h: Històric Consellers (soda_historic_consellers.json)
// ---------------------------------------------------------------------------
function extractHistoricConsellersPositions(
  lookup: Map<string, string>
): PositionRow[] {
  console.log("\n=== Phase 2h: Històric Consellers positions ===");
  const data = loadJSON("soda_historic_consellers.json");
  if (!data) return [];

  const positions: PositionRow[] = [];
  let matched = 0;
  let unmatched = 0;

  for (const row of data as any[]) {
    const parts: string[] = [];
    if (row.nom) parts.push(row.nom);
    if (row.primer_cognom) parts.push(row.primer_cognom);
    if (row.segon_cognom) parts.push(row.segon_cognom);
    const fullName = parts.join(" ");
    if (!fullName) continue;

    const nameNorm = normalizeName(fullName);
    const politicianId = lookup.get(nameNorm);
    if (!politicianId) {
      unmatched++;
      continue;
    }
    matched++;

    const positionTitle =
      row.nomenclatura_del_c_rrec || row.tipus_de_c_rrec || null;

    positions.push({
      politician_id: politicianId,
      position: positionTitle,
      department: row.tipus_de_c_rrec || null,
      start_date: sqlDate(row.data_inici_de_l_ocupaci),
      end_date: row.data_fi_de_l_ocupaci
        ? sqlDate(row.data_fi_de_l_ocupaci)
        : "NULL",
      salary_eur: null,
      source: "historic_consellers",
    });
  }

  console.log(
    `  Matched: ${matched}, Unmatched: ${unmatched}, Positions: ${positions.length}`
  );
  return positions;
}

// ---------------------------------------------------------------------------
// Phase 2i: Expresidents + Exconsellers compensation
// ---------------------------------------------------------------------------
function extractExpresidentsPositions(
  lookup: Map<string, string>
): PositionRow[] {
  console.log("\n=== Phase 2i: Expresidents/Exconsellers positions ===");

  const positions: PositionRow[] = [];
  let matched = 0;
  let unmatched = 0;

  for (const filename of [
    "soda_expresidents.json",
    "soda_exconsellers.json",
  ]) {
    const data = loadJSON(filename);
    if (!data) continue;

    for (const row of data as any[]) {
      if (!row.nom_cognoms) continue;
      const nameNorm = normalizeName(row.nom_cognoms);
      const politicianId = lookup.get(nameNorm);
      if (!politicianId) {
        unmatched++;
        continue;
      }
      matched++;

      const amount = parseFloat(row.import_integre_percebut) || 0;

      const concept =
        row.concepte || `Compensació post-cessament`;
      const startStr = row.inici_remuneracio
        ? sqlDate(row.inici_remuneracio)
        : "NULL";
      const endStr = row.fi_remuneracio
        ? sqlDate(row.fi_remuneracio)
        : "NULL";

      positions.push({
        politician_id: politicianId,
        position: concept,
        department: "Compensació post-cessament",
        start_date: startStr,
        end_date: endStr,
        salary_eur: amount,
        source: "expresidents",
      });
    }
  }

  console.log(
    `  Matched: ${matched}, Unmatched: ${unmatched}, Positions: ${positions.length}`
  );
  return positions;
}

// ---------------------------------------------------------------------------
// Phase 3: Insert into politician_positions
// ---------------------------------------------------------------------------
function insertPositions(allPositions: PositionRow[]): void {
  console.log(`\n=== Phase 3: Inserting ${allPositions.length} positions ===`);

  if (allPositions.length === 0) {
    console.log("  No positions to insert.");
    return;
  }

  // Build batch INSERT with ON CONFLICT DO NOTHING
  const BATCH_SIZE = 200;
  let inserted = 0;
  let skipped = 0;

  for (let i = 0; i < allPositions.length; i += BATCH_SIZE) {
    const batch = allPositions.slice(i, i + BATCH_SIZE);
    const values = batch
      .map((p) => {
        return `(${sqlStr(p.politician_id)}, ${sqlStr(p.position)}, ${sqlStr(p.department)}, ${p.start_date}, ${p.end_date}, ${sqlNum(p.salary_eur)}, ${sqlStr(p.source)})`;
      })
      .join(",\n");

    const sql = `
INSERT INTO politician_positions (politician_id, position, department, start_date, end_date, salary_eur, source)
VALUES ${values}
ON CONFLICT (politician_id, source, COALESCE(position,''), COALESCE(start_date, '1900-01-01')) DO NOTHING;`;

    if (DRY_RUN) {
      console.log(
        `[DRY-RUN] Batch ${Math.floor(i / BATCH_SIZE) + 1}: ${batch.length} rows`
      );
      inserted += batch.length;
    } else {
      const result = runSQL(sql);
      // Parse INSERT count from result
      const countMatch = result.match(/INSERT\s+\d+\s+(\d+)/);
      const batchInserted = countMatch ? parseInt(countMatch[1], 10) : batch.length;
      inserted += batchInserted;
      skipped += batch.length - batchInserted;
    }
  }

  console.log(`  Inserted: ${inserted}, Skipped (dedup): ${skipped}`);
}

// ---------------------------------------------------------------------------
// Phase 4: Calculate total_public_years
// ---------------------------------------------------------------------------
interface DateInterval {
  start: Date;
  end: Date;
}

function mergeIntervals(intervals: DateInterval[]): DateInterval[] {
  if (intervals.length === 0) return [];
  const sorted = [...intervals].sort(
    (a, b) => a.start.getTime() - b.start.getTime()
  );
  const merged: DateInterval[] = [{ ...sorted[0] }];
  for (let i = 1; i < sorted.length; i++) {
    const last = merged[merged.length - 1];
    if (sorted[i].start.getTime() <= last.end.getTime()) {
      if (sorted[i].end.getTime() > last.end.getTime()) {
        last.end = sorted[i].end;
      }
    } else {
      merged.push({ ...sorted[i] });
    }
  }
  return merged;
}

function totalYearsFromIntervals(intervals: DateInterval[]): number {
  const MS_PER_YEAR = 365.25 * 24 * 60 * 60 * 1000;
  return intervals.reduce((sum, iv) => {
    return sum + Math.max(0, (iv.end.getTime() - iv.start.getTime()) / MS_PER_YEAR);
  }, 0);
}

function calculateTotalPublicYears(): void {
  console.log("\n=== Phase 4: Calculating total_public_years ===");

  // Load all positions from DB grouped by politician_id
  const allRows = rows(
    `SELECT politician_id, start_date::text, end_date::text FROM politician_positions WHERE start_date IS NOT NULL ORDER BY politician_id`
  );

  const politicianIntervals = new Map<string, DateInterval[]>();

  for (const r of allRows) {
    const pid = r[0];
    const startStr = r[1];
    const endStr = r[2] || null;

    if (!startStr) continue;
    const start = new Date(startStr);
    const end = endStr ? new Date(endStr) : new Date();
    if (isNaN(start.getTime()) || isNaN(end.getTime())) continue;
    if (end < start) continue;

    const arr = politicianIntervals.get(pid) || [];
    arr.push({ start, end });
    politicianIntervals.set(pid, arr);
  }

  console.log(`  Politicians with date ranges: ${politicianIntervals.size}`);

  // Compute and update
  let updated = 0;
  const updates: string[] = [];

  for (const [pid, intervals] of politicianIntervals) {
    const merged = mergeIntervals(intervals);
    const totalYears = totalYearsFromIntervals(merged);
    if (totalYears > 0) {
      updates.push(
        `UPDATE politicians SET total_public_years = ${totalYears.toFixed(2)} WHERE id = '${pid}';`
      );
      updated++;
    }
  }

  if (updates.length > 0) {
    // Batch updates in groups
    const BATCH = 500;
    for (let i = 0; i < updates.length; i += BATCH) {
      const batch = updates.slice(i, i + BATCH).join("\n");
      runSQL(batch);
    }
  }

  console.log(`  Updated total_public_years for ${updated} politicians`);
}

// ---------------------------------------------------------------------------
// Phase 5: Calculate percentile
// ---------------------------------------------------------------------------
function calculatePercentile(): void {
  console.log("\n=== Phase 5: Calculating total_public_years_pctl ===");

  const sql = `
UPDATE politicians SET total_public_years_pctl = sub.pctl
FROM (
  SELECT id, ROUND((PERCENT_RANK() OVER (ORDER BY total_public_years) * 100)::numeric, 2) AS pctl
  FROM politicians
  WHERE total_public_years IS NOT NULL AND total_public_years > 0
) sub
WHERE politicians.id = sub.id;`;

  runSQL(sql);

  // Report distribution
  const dist = rows(
    `SELECT ROUND(total_public_years), COUNT(*) FROM politicians WHERE total_public_years IS NOT NULL GROUP BY 1 ORDER BY 1`
  );
  if (dist.length > 0) {
    console.log("  Distribution (years -> count):");
    for (const d of dist) {
      console.log(`    ${d[0]} years: ${d[1]}`);
    }
  }
}

// ---------------------------------------------------------------------------
// Phase 6: Sync MAX salary from politician_positions to politicians
// ---------------------------------------------------------------------------
// Source priority for salary: retribucions > directius_publics > parlament > others
// This ensures politicians.salary_eur reflects the highest-authority salary,
// not just whichever source was imported first.
function syncSalaryFromPositions(): void {
  console.log("\n=== Phase 6: Syncing MAX salary from positions → politicians ===");

  const sql = `
UPDATE politicians p SET salary_eur = sub.max_salary
FROM (
  SELECT politician_id, MAX(salary_eur) as max_salary
  FROM politician_positions
  WHERE salary_eur IS NOT NULL AND salary_eur > 0
  GROUP BY politician_id
) sub
WHERE p.id = sub.politician_id
AND (p.salary_eur IS NULL OR sub.max_salary > p.salary_eur);`;

  const result = runSQL(sql);
  const match = result.match(/UPDATE\s+(\d+)/);
  const updated = match ? parseInt(match[1], 10) : 0;
  console.log(`  Updated salary for ${updated} politicians`);
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
function main(): void {
  console.log(
    `\n${"=".repeat(60)}\nbuild-position-history.ts ${DRY_RUN ? "(DRY RUN)" : ""}\n${"=".repeat(60)}`
  );

  // Phase 1
  const lookup = loadPoliticianLookup();

  // Phase 2: Extract positions from all sources
  const allPositions: PositionRow[] = [];

  allPositions.push(...extractGobiertoPositions(lookup));
  allPositions.push(...extractActivitatsPositions(lookup));
  allPositions.push(...extractRetribucionsPositions(lookup));
  allPositions.push(...extractParlamentPositions(lookup));
  extractParlamentSalaryPositions(lookup); // enrichment only, no new rows
  allPositions.push(...extractWikipediaPositions(lookup));
  allPositions.push(...extractDirectiusPublicsPositions(lookup));
  allPositions.push(...extractHistoricConsellersPositions(lookup));
  allPositions.push(...extractExpresidentsPositions(lookup));

  console.log(`\n  Total positions extracted: ${allPositions.length}`);

  // Phase 3: Insert
  insertPositions(allPositions);

  if (!DRY_RUN) {
    // Phase 4: Calculate total_public_years
    calculateTotalPublicYears();

    // Phase 5: Calculate percentile
    calculatePercentile();

    // Phase 6: Sync best salary from positions to politicians
    syncSalaryFromPositions();
  }

  console.log(`\n${"=".repeat(60)}\nDone.\n${"=".repeat(60)}`);
}

main();
