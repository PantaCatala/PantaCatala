/**
 * sync-personal-eventual.ts
 *
 * Fetches dataset pgq8-2pgt (Relació de llocs de treball del personal eventual)
 * from analisi.transparenciacatalunya.cat and upserts into personal_eventual_positions.
 *
 * 181 records per year. No individual names — position titles only.
 * Sync strategy: DELETE all rows for year N + INSERT fresh (complete snapshot source).
 * Politician links survive sync via separate personal_eventual_politician_links table.
 *
 * Usage:
 *   npx tsx scripts/sync-personal-eventual.ts           # fetch + update DB
 *   npx tsx scripts/sync-personal-eventual.ts --dry-run # preview only
 */

import { execSync } from "child_process";

const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");

const BASE_URL =
  "https://analisi.transparenciacatalunya.cat/resource/pgq8-2pgt.json";

const PSQL_PREFIX =
  "docker exec supabase_db_Menjometre psql -U postgres -t -A -F '|'";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface PersonalEventualRecord {
  any?: string;
  departament?: string;
  unitat_directiva?: string;
  nom_lloc?: string;
  condicio?: string;
  assim_retributiva?: string;
  grup?: string;
  nivell?: string;
  complement_espec_fic?: string;
  codi?: string;
  norma?: string;
  horari?: string;
  observacions?: string;
  [key: string]: string | undefined;
}

// ---------------------------------------------------------------------------
// SQL helpers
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
  if (s == null || s.trim() === "" || s === "NA") return "NULL";
  return `'${escapeSQL(s.trim())}'`;
}

function sqlNum(s: string | null | undefined): string {
  if (s == null || s.trim() === "") return "NULL";
  const n = parseFloat(s.replace(",", "."));
  return isNaN(n) ? "NULL" : String(n);
}

function sqlInt(s: string | null | undefined): string {
  if (s == null || s.trim() === "") return "NULL";
  const n = parseInt(s, 10);
  return isNaN(n) ? "NULL" : String(n);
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
      timeout: 60_000,
      maxBuffer: 50 * 1024 * 1024,
    }).trim();
  } catch (e: any) {
    console.error(`SQL error: ${e.stderr || e.message}`);
    throw e;
  }
}

// ---------------------------------------------------------------------------
// Fetch
// ---------------------------------------------------------------------------
async function fetchAllRecords(): Promise<PersonalEventualRecord[]> {
  console.log("  Fetching pgq8-2pgt...");
  // Dataset has ~181 records — single request is sufficient
  const url = `${BASE_URL}?$limit=2000&$order=:id`;
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(
      `SODA fetch failed: ${response.status} ${response.statusText}`
    );
  }
  const records = (await response.json()) as PersonalEventualRecord[];
  console.log(`  Fetched ${records.length} records.`);
  return records;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  console.log("=== sync-personal-eventual ===");
  if (DRY_RUN) console.log("  (dry-run mode)");

  const records = await fetchAllRecords();
  if (records.length === 0) {
    console.error("No records fetched — aborting.");
    process.exit(1);
  }

  // Determine year from data (field `any` in the API response)
  // Group by year in case the dataset spans multiple years
  const byYear = new Map<number, PersonalEventualRecord[]>();
  for (const r of records) {
    const yr = parseInt(r["any"] ?? "", 10);
    if (isNaN(yr)) {
      console.warn(`  Skipping record with missing year: codi=${r.codi}`);
      continue;
    }
    if (!byYear.has(yr)) byYear.set(yr, []);
    byYear.get(yr)!.push(r);
  }

  console.log(
    `  Years in dataset: ${[...byYear.keys()].sort().join(", ")}`
  );

  for (const [year, yearRecords] of byYear) {
    console.log(
      `\n  Syncing year ${year} (${yearRecords.length} records)...`
    );

    // Build INSERT values
    const values: string[] = yearRecords.map((r) => {
      const yr = year;
      const departament = sqlStr(r.departament);
      const nom_lloc = sqlStr(r.nom_lloc ?? r.condicio);
      const assim = sqlStr(r.assim_retributiva);
      const grup = sqlStr(r.grup);
      const nivell = sqlInt(r.nivell);
      const complement = sqlNum(r.complement_espec_fic);
      const codi = sqlStr(r.codi);
      return `(${yr}, ${departament}, ${nom_lloc}, ${assim}, ${grup}, ${nivell}, ${complement}, ${codi}, 'personal_eventual')`;
    });

    // Atomic DELETE + INSERT in a single transaction
    const sql = `
BEGIN;
DELETE FROM personal_eventual_positions WHERE year = ${year};
INSERT INTO personal_eventual_positions
  (year, departament, nom_lloc, assim_retributiva, grup, nivell, complement_espec, codi, source)
VALUES
  ${values.join(",\n  ")}
ON CONFLICT (year, codi) DO UPDATE SET
  departament       = EXCLUDED.departament,
  nom_lloc          = EXCLUDED.nom_lloc,
  assim_retributiva = EXCLUDED.assim_retributiva,
  grup              = EXCLUDED.grup,
  nivell            = EXCLUDED.nivell,
  complement_espec  = EXCLUDED.complement_espec,
  source            = EXCLUDED.source;
COMMIT;
    `.trim();

    runSQL(sql);

    if (!DRY_RUN) {
      // Verify row count
      const result = runSQL(
        `SELECT COUNT(*) FROM personal_eventual_positions WHERE year = ${year};`
      );
      console.log(`  ✓ ${year}: ${result.trim()} rows in DB`);
    }
  }

  console.log("\n=== Done ===");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
