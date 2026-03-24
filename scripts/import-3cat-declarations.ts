/**
 * import-3cat-declarations.ts
 *
 * Imports patrimony declaration data from 3cat.cat Datawrapper extracts
 * into the political_declarations table.
 *
 * Two legislature files:
 *   - Legislature XIII (2021): TSV, European number format ("3.000,00")
 *   - Legislature XV  (2024): CSV, US number format ("608,309.89")
 *
 * Usage:
 *   npx tsx scripts/import-3cat-declarations.ts
 */

import { execSync } from "child_process";
import * as fs from "fs";
import * as path from "path";
import { normalizeName } from "./lib/normalize";

const DATA_DIR = path.join(process.cwd(), "internal", "raw-political-data");
const PSQL_PREFIX =
  "docker exec supabase_db_Menjometre psql -U postgres -t -A -F '|'";

// ---------------------------------------------------------------------------
// Helpers (same patterns as import-political-data.ts)
// ---------------------------------------------------------------------------
function runSQL(sql: string): string {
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

function sqlNum(n: number | null | undefined): string {
  if (n == null || isNaN(n)) return "NULL";
  return String(Math.round(n * 100) / 100);
}

function executeBatch(statements: string[]): void {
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
    } catch (e: any) {
      console.log(`  Batch ${Math.floor(i / BATCH_SIZE) + 1} failed, retrying individually...`);
      for (const stmt of batch) {
        try {
          execSync(`${PSQL_PREFIX} -c ${shellQuote(stmt)}`, {
            encoding: "utf-8",
            timeout: 30000,
            maxBuffer: 10 * 1024 * 1024,
          });
        } catch (e2: any) {
          const preview = stmt.length > 300 ? stmt.slice(0, 300) + "..." : stmt;
          console.error(`  ERROR on statement: ${preview}`);
          console.error(`  ${(e2 as Error).message?.slice(0, 200)}`);
        }
      }
    }
    executed += batch.length;
    if (executed % 100 === 0 || executed === statements.length) {
      console.log(`  Progress: ${executed}/${statements.length} statements`);
    }
  }
}

// ---------------------------------------------------------------------------
// Number parsing
// ---------------------------------------------------------------------------

/**
 * Parse European format: "3.000,00" (dot=thousands, comma=decimal).
 * "-" means zero/none.
 */
function parseEuropeanNumber(raw: string): number {
  const s = raw.trim();
  if (!s || s === "-" || s === "0" || s === "0,00") return 0;
  // Remove thousands separator (dots), replace decimal comma with dot
  const cleaned = s.replace(/\./g, "").replace(",", ".");
  const val = parseFloat(cleaned);
  return isNaN(val) ? 0 : val;
}

/**
 * Parse US/international format: "608,309.89" (comma=thousands, dot=decimal).
 * Trailing spaces are stripped.
 */
function parseUSNumber(raw: string): number {
  const s = raw.trim();
  if (!s || s === "-" || s === "0" || s === "0.00") return 0;
  // Remove thousands separator (commas)
  const cleaned = s.replace(/,/g, "");
  const val = parseFloat(cleaned);
  return isNaN(val) ? 0 : val;
}

// ---------------------------------------------------------------------------
// CSV/TSV parsing
// ---------------------------------------------------------------------------

interface Declaration3cat {
  nom: string;
  cognoms: string;
  partit: string;
  bensImmobles: number;
  capitalMobiliari: number;
  prestecs: number;
  legislature: number;
}

function parseLeg13TSV(): Declaration3cat[] {
  const filePath = path.join(DATA_DIR, "3cat_leg13_patrimoni_summary.csv");
  if (!fs.existsSync(filePath)) {
    console.error(`File not found: ${filePath}`);
    return [];
  }
  const content = fs.readFileSync(filePath, "utf-8");
  const lines = content.split("\n").filter((l) => l.trim());
  // Skip header
  const results: Declaration3cat[] = [];
  for (let i = 1; i < lines.length; i++) {
    const parts = lines[i].split("\t");
    if (parts.length < 6) continue;
    const nom = parts[0].trim();
    const cognoms = parts[1].trim();
    if (!nom && !cognoms) continue;
    results.push({
      nom,
      cognoms,
      partit: parts[2].trim(),
      bensImmobles: parseEuropeanNumber(parts[3]),
      capitalMobiliari: parseEuropeanNumber(parts[4]),
      prestecs: parseEuropeanNumber(parts[5]),
      legislature: 13,
    });
  }
  return results;
}

/**
 * Parse participacions CSV for leg 13 and return a map of name → total participacions value.
 * These company stakes are NOT included in the patrimoni_summary capitalMobiliari column.
 */
function parseLeg13Participacions(): Map<string, number> {
  const filePath = path.join(DATA_DIR, "3cat_leg13_participacions.csv");
  if (!fs.existsSync(filePath)) {
    console.log("  3cat_leg13_participacions.csv not found — skipping");
    return new Map();
  }
  const content = fs.readFileSync(filePath, "utf-8");
  const lines = content.split("\n").filter((l) => l.trim());
  const result = new Map<string, number>();

  for (let i = 1; i < lines.length; i++) {
    const parts = lines[i].split("\t");
    if (parts.length < 7) continue;
    const nom = parts[0].trim();
    const cognoms = parts[1].trim();
    if (!nom && !cognoms) continue;
    const key = normalizeName(`${nom} ${cognoms}`);
    // Column 6 = "% Valor" (ownership-adjusted value of the participation)
    const pctValor = parseEuropeanNumber(parts[6]);
    if (pctValor > 0) {
      result.set(key, (result.get(key) || 0) + pctValor);
    }
  }
  console.log(`  Leg XIII participacions: ${result.size} politicians with company stakes`);
  return result;
}

function parseLeg15CSV(): Declaration3cat[] {
  const filePath = path.join(DATA_DIR, "3cat_leg15_patrimoni_summary.csv");
  if (!fs.existsSync(filePath)) {
    console.error(`File not found: ${filePath}`);
    return [];
  }
  const content = fs.readFileSync(filePath, "utf-8");
  const lines = content.split("\n").filter((l) => l.trim());
  const results: Declaration3cat[] = [];

  for (let i = 1; i < lines.length; i++) {
    // CSV parsing: handle quoted fields with commas inside
    const parts = parseCSVLine(lines[i]);
    if (parts.length < 6) continue;
    const nom = parts[0].trim();
    const cognoms = parts[1].trim();
    if (!nom && !cognoms) continue;
    results.push({
      nom,
      cognoms,
      partit: parts[2].trim(),
      bensImmobles: parseUSNumber(parts[3]),
      capitalMobiliari: parseUSNumber(parts[4]),
      prestecs: parseUSNumber(parts[5]),
      legislature: 15,
    });
  }
  return results;
}

/**
 * Simple CSV line parser that handles quoted fields.
 */
function parseCSVLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && i + 1 < line.length && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
function main(): void {
  console.log("=== Import 3cat Patrimony Declarations ===\n");

  // Step 0: Alter schema — make deputy_code nullable and add 3cat-compatible unique index
  console.log("Step 0: Schema adjustments...");
  runSQL("ALTER TABLE political_declarations ALTER COLUMN deputy_code DROP NOT NULL;");
  console.log("  Made deputy_code nullable.");

  // Add a unique index for 3cat dedup: (politician_id, legislature, source) WHERE source = '3cat'
  try {
    runSQL("CREATE UNIQUE INDEX IF NOT EXISTS idx_political_decl_3cat_dedup ON political_declarations (politician_id, legislature, source) WHERE source = '3cat';");
    console.log("  Created idx_political_decl_3cat_dedup index.");
  } catch {
    console.log("  idx_political_decl_3cat_dedup index already exists.");
  }

  // Step 1: Parse files
  console.log("\nStep 1: Parsing CSV/TSV files...");
  const leg13 = parseLeg13TSV();
  const leg13Participacions = parseLeg13Participacions();
  const leg15 = parseLeg15CSV();
  console.log(`  Legislature XIII (2021): ${leg13.length} declarations`);
  console.log(`  Legislature XV  (2024): ${leg15.length} declarations`);

  // Enrich leg 13 capitalMobiliari with participacions data
  if (leg13Participacions.size > 0) {
    let enriched = 0;
    for (const decl of leg13) {
      const key = normalizeName(`${decl.nom} ${decl.cognoms}`);
      const partValue = leg13Participacions.get(key);
      if (partValue && partValue > 0) {
        decl.capitalMobiliari += partValue;
        enriched++;
      }
    }
    console.log(`  Enriched ${enriched} leg XIII declarations with participacions data`);
  }

  // Step 2: Build politician lookup (name_normalized → politician_id)
  console.log("\nStep 2: Building politician name lookup...");
  const politicianRows = runSQL(
    "SELECT id, name_normalized FROM politicians ORDER BY CASE source WHEN 'parlament' THEN 1 WHEN 'retribucions' THEN 2 WHEN 'activitats' THEN 3 ELSE 4 END;"
  );
  const nameToId = new Map<string, string>();
  for (const line of politicianRows.split("\n")) {
    if (!line.trim()) continue;
    const [id, nameNorm] = line.split("|");
    if (!nameToId.has(nameNorm)) {
      nameToId.set(nameNorm, id);
    }
  }
  console.log(`  ${nameToId.size} unique normalized names in politicians table.`);

  // Step 3: Match and import
  console.log("\nStep 3: Matching and importing declarations...");
  const allDeclarations = [...leg13, ...leg15];
  let matched = 0;
  let unmatched = 0;
  let fuzzyMatched = 0;
  const unmatchedNames: string[] = [];
  const sqlStatements: string[] = [];

  // Delete existing 3cat declarations to avoid stale data
  sqlStatements.push("DELETE FROM political_declarations WHERE source = '3cat';");

  for (const decl of allDeclarations) {
    const fullName = `${decl.nom} ${decl.cognoms}`;
    const nameNorm = normalizeName(fullName);

    let politicianId = nameToId.get(nameNorm);

    // Fuzzy matching: try without middle initials, try re-ordering
    if (!politicianId) {
      // Try: strip "i" connector words and compare
      const nameWords = nameNorm.split(" ");
      for (const [existingNorm, existingId] of nameToId.entries()) {
        const existingWords = existingNorm.split(" ");
        // Match if first name + first surname match
        if (
          nameWords.length >= 2 &&
          existingWords.length >= 2 &&
          nameWords[0] === existingWords[0] &&
          (nameWords[1] === existingWords[1] || nameWords[nameWords.length - 1] === existingWords[existingWords.length - 1])
        ) {
          // Additional check: at least 2 words in common
          const common = nameWords.filter((w) => existingWords.includes(w));
          if (common.length >= 2) {
            politicianId = existingId;
            fuzzyMatched++;
            break;
          }
        }
      }
    }

    // Try matching with "IL LM SR" prefix stripped from DB names
    if (!politicianId) {
      for (const [existingNorm, existingId] of nameToId.entries()) {
        const cleaned = existingNorm.replace(/^IL LM SR /, "").replace(/^SRA /, "");
        if (cleaned === nameNorm) {
          politicianId = existingId;
          fuzzyMatched++;
          break;
        }
      }
    }

    if (!politicianId) {
      unmatched++;
      unmatchedNames.push(`  [Leg ${decl.legislature}] ${fullName} (${nameNorm})`);
      continue;
    }

    matched++;

    const realEstate = decl.bensImmobles;
    const financial = decl.capitalMobiliari;
    const debts = decl.prestecs;
    const totalAssets = realEstate + financial;
    const totalNet = totalAssets - debts;

    sqlStatements.push(
      `INSERT INTO political_declarations (politician_id, deputy_code, legislature, source, real_estate_total, financial_assets_total, debts_total, total_assets, total_patrimony_net) VALUES ('${politicianId}', NULL, ${decl.legislature}, '3cat', ${sqlNum(realEstate)}, ${sqlNum(financial)}, ${sqlNum(debts)}, ${sqlNum(totalAssets)}, ${sqlNum(totalNet)}) ON CONFLICT (politician_id, legislature, source) WHERE source = '3cat' DO UPDATE SET real_estate_total = EXCLUDED.real_estate_total, financial_assets_total = EXCLUDED.financial_assets_total, debts_total = EXCLUDED.debts_total, total_assets = EXCLUDED.total_assets, total_patrimony_net = EXCLUDED.total_patrimony_net;`
    );
  }

  console.log(`  Matched: ${matched} (${fuzzyMatched} fuzzy)`);
  console.log(`  Unmatched: ${unmatched}`);
  if (unmatchedNames.length > 0) {
    console.log("  Unmatched names:");
    for (const n of unmatchedNames) console.log(n);
  }

  console.log(`\n  Executing ${sqlStatements.length} SQL statements...`);
  executeBatch(sqlStatements);

  // Verify
  const leg13count = runSQL("SELECT COUNT(*) FROM political_declarations WHERE source = '3cat' AND legislature = 13;");
  const leg15count = runSQL("SELECT COUNT(*) FROM political_declarations WHERE source = '3cat' AND legislature = 15;");
  console.log(`\n  Imported: ${leg13count} leg XIII + ${leg15count} leg XV = ${parseInt(leg13count) + parseInt(leg15count)} total 3cat declarations`);

  // Step 4: Recompute efecte carrec (including 3cat data)
  console.log("\n=== Step 4: Recompute Efecte Carrec ===\n");
  recomputeEfecteCarrec();

  // Step 5: Verification
  console.log("\n=== Step 5: Verification ===\n");
  verify();
}

function recomputeEfecteCarrec(): void {
  // Get ALL declarations (live, wayback, 3cat) grouped by politician
  const rows = runSQL(
    "SELECT politician_id, legislature, total_patrimony_net, source FROM political_declarations WHERE total_patrimony_net IS NOT NULL ORDER BY politician_id, legislature ASC;"
  );

  if (!rows) {
    console.log("  No declarations found.");
    return;
  }

  // Group by politician, keep best per legislature (prefer 'live' > '3cat' > 'wayback')
  const byPolitician = new Map<string, Map<number, { net: number; source: string }>>();

  const sourcePriority: Record<string, number> = { live: 1, "3cat": 2, wayback: 3 };

  for (const line of rows.split("\n")) {
    if (!line.trim()) continue;
    const [pid, leg, net, source] = line.split("|");
    const legNum = parseInt(leg, 10);
    const netVal = parseFloat(net);

    if (!byPolitician.has(pid)) byPolitician.set(pid, new Map());
    const legMap = byPolitician.get(pid)!;

    const existing = legMap.get(legNum);
    const currentPrio = sourcePriority[source] ?? 99;
    const existingPrio = existing ? (sourcePriority[existing.source] ?? 99) : 999;

    if (currentPrio < existingPrio) {
      legMap.set(legNum, { net: netVal, source });
    }
  }

  // Get salary data
  const salaryRows = runSQL(
    "SELECT name_normalized, salary_eur FROM politicians WHERE salary_eur IS NOT NULL AND source = 'retribucions';"
  );
  const salaryByNorm = new Map<string, number>();
  for (const line of salaryRows.split("\n")) {
    if (!line.trim()) continue;
    const [nameNorm, sal] = line.split("|");
    salaryByNorm.set(nameNorm, parseFloat(sal));
  }

  const pidToNorm = new Map<string, string>();
  const pidRows = runSQL("SELECT id, name_normalized FROM politicians;");
  for (const line of pidRows.split("\n")) {
    if (!line.trim()) continue;
    const [id, nameNorm] = line.split("|");
    pidToNorm.set(id, nameNorm);
  }

  const DEFAULT_DEPUTY_SALARY = 80000;

  const sqlStatements: string[] = [];
  sqlStatements.push("DELETE FROM political_efecte_carrec;");

  let computed = 0;

  for (const [pid, legMap] of byPolitician.entries()) {
    const legs = [...legMap.keys()].sort((a, b) => a - b);
    if (legs.length < 2) continue;

    const earliest = legMap.get(legs[0])!;
    const latest = legMap.get(legs[legs.length - 1])!;

    const changeEur = latest.net - earliest.net;
    const changePct =
      earliest.net !== 0
        ? (changeEur / Math.abs(earliest.net)) * 100
        : null;

    const yearsBetween = (legs.length - 1) * 4;
    const nameNorm = pidToNorm.get(pid);
    const salary =
      (nameNorm ? salaryByNorm.get(nameNorm) : null) ?? DEFAULT_DEPUTY_SALARY;
    const estimatedSalaryTotal = salary * yearsBetween;

    const expectedSavings = estimatedSalaryTotal * 0.3;
    const efecteRatio =
      expectedSavings > 0 ? changeEur / expectedSavings : null;

    sqlStatements.push(
      `INSERT INTO political_efecte_carrec (politician_id, earliest_legislature, latest_legislature, earliest_net, latest_net, change_eur, change_pct, estimated_salary_total, efecte_ratio) VALUES ('${pid}', ${legs[0]}, ${legs[legs.length - 1]}, ${sqlNum(earliest.net)}, ${sqlNum(latest.net)}, ${sqlNum(changeEur)}, ${sqlNum(changePct != null ? Math.round(changePct * 100) / 100 : null)}, ${sqlNum(estimatedSalaryTotal)}, ${sqlNum(efecteRatio != null ? Math.round(efecteRatio * 100) / 100 : null)}) ON CONFLICT (politician_id) DO UPDATE SET earliest_legislature = EXCLUDED.earliest_legislature, latest_legislature = EXCLUDED.latest_legislature, earliest_net = EXCLUDED.earliest_net, latest_net = EXCLUDED.latest_net, change_eur = EXCLUDED.change_eur, change_pct = EXCLUDED.change_pct, estimated_salary_total = EXCLUDED.estimated_salary_total, efecte_ratio = EXCLUDED.efecte_ratio;`
    );
    computed++;
  }

  console.log(`  ${byPolitician.size} politicians with declarations, ${computed} with 2+ legislatures.`);
  if (computed > 0) {
    console.log(`  Executing ${sqlStatements.length} statements...`);
    executeBatch(sqlStatements);
  }

  const count = runSQL("SELECT COUNT(*) FROM political_efecte_carrec;");
  console.log(`  Total efecte_carrec records: ${count}`);
}

function verify(): void {
  // 1. Declarations per legislature
  console.log("--- Declarations per legislature & source ---");
  const declStats = runSQL(
    "SELECT legislature, source, COUNT(*) FROM political_declarations GROUP BY legislature, source ORDER BY legislature, source;"
  );
  for (const line of declStats.split("\n")) {
    if (!line.trim()) continue;
    const [leg, src, cnt] = line.split("|");
    console.log(`  Legislature ${leg} [${src}]: ${cnt} declarations`);
  }

  // 2. Deputies with declarations in BOTH leg 13 and 15
  const bothLegs = runSQL(
    `SELECT COUNT(DISTINCT p.id)
     FROM politicians p
     JOIN political_declarations d1 ON d1.politician_id = p.id AND d1.legislature = 13
     JOIN political_declarations d2 ON d2.politician_id = p.id AND d2.legislature = 15;`
  );
  console.log(`\n--- Deputies with declarations in BOTH legislature 13 AND 15: ${bothLegs} ---`);

  // 3. Patrimony change distribution
  console.log("\n--- Patrimony change distribution ---");
  const distRows = runSQL(
    `SELECT
       SUM(CASE WHEN change_eur > 1000 THEN 1 ELSE 0 END) AS positive,
       SUM(CASE WHEN change_eur BETWEEN -1000 AND 1000 THEN 1 ELSE 0 END) AS unchanged,
       SUM(CASE WHEN change_eur < -1000 THEN 1 ELSE 0 END) AS negative,
       COUNT(*) AS total
     FROM political_efecte_carrec;`
  );
  if (distRows) {
    const [pos, unch, neg, total] = distRows.split("|");
    console.log(`  Positive (>1K): ${pos}`);
    console.log(`  Unchanged (+-1K): ${unch}`);
    console.log(`  Negative (<-1K): ${neg}`);
    console.log(`  Total: ${total}`);
  }

  // 4. Top 10 patrimony increase
  console.log("\n--- Top 10 patrimony INCREASE ---");
  const top10 = runSQL(
    `SELECT p.name, ec.change_eur, ec.change_pct, ec.earliest_net, ec.latest_net, ec.earliest_legislature, ec.latest_legislature
     FROM political_efecte_carrec ec
     JOIN politicians p ON p.id = ec.politician_id
     ORDER BY ec.change_eur DESC
     LIMIT 10;`
  );
  for (const line of top10.split("\n")) {
    if (!line.trim()) continue;
    const [name, change, pct, early, late, legE, legL] = line.split("|");
    console.log(`  ${name}: +${parseFloat(change).toLocaleString("ca-ES")} EUR (${pct}%) | ${early} → ${late} | leg ${legE}→${legL}`);
  }

  // 5. Bottom 10 patrimony decrease
  console.log("\n--- Bottom 10 patrimony DECREASE ---");
  const bottom10 = runSQL(
    `SELECT p.name, ec.change_eur, ec.change_pct, ec.earliest_net, ec.latest_net, ec.earliest_legislature, ec.latest_legislature
     FROM political_efecte_carrec ec
     JOIN politicians p ON p.id = ec.politician_id
     ORDER BY ec.change_eur ASC
     LIMIT 10;`
  );
  for (const line of bottom10.split("\n")) {
    if (!line.trim()) continue;
    const [name, change, pct, early, late, legE, legL] = line.split("|");
    console.log(`  ${name}: ${parseFloat(change).toLocaleString("ca-ES")} EUR (${pct}%) | ${early} → ${late} | leg ${legE}→${legL}`);
  }

  // 6. Total efecte_carrec records
  const totalEC = runSQL("SELECT COUNT(*) FROM political_efecte_carrec;");
  console.log(`\n--- Total efecte_carrec records: ${totalEC} ---`);
}

main();
