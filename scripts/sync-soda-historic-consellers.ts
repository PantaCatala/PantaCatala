/**
 * sync-soda-historic-consellers.ts
 *
 * Fetches dataset ej77-hz8x (Presidents, VP i Consellers — històric) from
 * analisi.transparenciacatalunya.cat.
 *
 * 230 records from 1980 to present with exact dates and DOGC references.
 * Matches against existing politicians; inserts positions with source='historic_consellers'.
 * Assigns party via wikipedia_governs.json govern→year→party mapping.
 *
 * Usage:
 *   npx tsx scripts/sync-soda-historic-consellers.ts              # fetch + update DB
 *   npx tsx scripts/sync-soda-historic-consellers.ts --dry-run    # preview only
 *   npx tsx scripts/sync-soda-historic-consellers.ts --fetch-only # save raw data, skip DB
 */

import { execSync } from "child_process";
import * as fs from "fs";
import * as path from "path";
import { normalizeName } from "./lib/normalize";

const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const FETCH_ONLY = args.includes("--fetch-only");

const BASE_URL =
  "https://analisi.transparenciacatalunya.cat/resource/ej77-hz8x.json";
const PAGE_SIZE = 1000;

const DATA_DIR = path.join(process.cwd(), "internal", "raw-political-data");
const OUTPUT_FILE = path.join(DATA_DIR, "soda_historic_consellers.json");
const PSQL_PREFIX =
  "docker exec supabase_db_Menjometre psql -U postgres -t -A -F '|'";

// ---------------------------------------------------------------------------
// Govern period → Party mapping
// ---------------------------------------------------------------------------
interface GovernPeriod {
  start: string;
  end: string | null;
  party: string;
}

const GOVERN_PERIODS: GovernPeriod[] = [
  { start: "1980-04-28", end: "2003-12-17", party: "CiU" },
  { start: "2003-12-17", end: "2006-11-29", party: "PSC" },
  { start: "2006-11-29", end: "2010-12-28", party: "PSC" },
  { start: "2010-12-28", end: "2016-01-14", party: "CiU" },
  { start: "2016-01-14", end: "2018-05-29", party: "JxSí" },
  { start: "2018-05-29", end: "2021-05-24", party: "JxCat" },
  { start: "2021-05-24", end: "2024-08-12", party: "ERC" },
  { start: "2024-08-12", end: null, party: "PSC" },
];

// Coalition department → party overrides (for VP/consellers in coalition governs)
const COALITION_OVERRIDES: Record<
  string,
  Array<[RegExp, string]>
> = {
  // Tripartit I (2003-2006): PSC lead, ERC + ICV
  "2003-2006": [
    [/Governació|Interior/i, "ERC"],
    [/Economia|Comerç|Turisme|Consum/i, "ERC"],
    [/Medi\s*Ambient/i, "ICV"],
    [/Relacions\s*Institucionals/i, "ICV"],
  ],
  // Tripartit II (2006-2010): PSC lead, ERC + ICV
  "2006-2010": [
    [/Governació|Administracions/i, "ERC"],
    [/Innovació/i, "ERC"],
    [/Universitats|Recerca/i, "ERC"],
    [/Política\s*Territorial|Obres/i, "ERC"],
    [/Agricultura/i, "ERC"],
    [/Medi\s*Ambient/i, "ICV"],
    [/Habitatge/i, "ICV"],
    [/Relacions\s*Institucionals/i, "ICV"],
    [/Acció\s*Social/i, "ICV"],
  ],
  // ERC-Junts (2018-2021): JxCat lead, ERC
  "2018-2021": [
    [/Treball|Afers\s*Socials|Famílies/i, "ERC"],
    [/Territori|Sostenibilitat/i, "ERC"],
    [/Agricultura|Ramaderia|Pesca/i, "ERC"],
    [/Acció\s*Exterior|Transparència/i, "ERC"],
    [/Interior/i, "ERC"],
    [/Salut/i, "ERC"],
  ],
  // ERC-Junts (2021-2024): ERC lead, Junts
  "2021-2024": [
    [/Economi|Hisenda/i, "Junts"],
    [/Empresa|Treball/i, "Junts"],
    [/Polítiques\s*Digitals|Territori/i, "Junts"],
    [/Recerca|Universitats/i, "Junts"],
    [/Acció\s*Exterior/i, "Junts"],
    [/Drets\s*Socials/i, "Junts"],
  ],
  // PSC-Comuns (2024-2028): PSC lead, Comuns
  "2024-2028": [
    [/Territori|Habitatge|Transició\s*Ecològica/i, "Comuns"],
    [/Igualtat|Feminismes/i, "Comuns"],
  ],
};

/**
 * Determine party for a position based on start date and position title.
 */
function resolveParty(
  startDate: string | null,
  positionTitle: string | null
): string {
  if (!startDate) return "Desconegut";

  // Find the govern period
  for (const period of GOVERN_PERIODS) {
    const start = period.start;
    const end = period.end || "9999-12-31";
    if (startDate >= start && startDate < end) {
      // Check coalition overrides if we have the position title
      if (positionTitle) {
        // Match coalition override by checking if the start date falls within the override's year range
        for (const [key, rules] of Object.entries(COALITION_OVERRIDES)) {
          const [kStart, kEnd] = key.split("-");
          const overrideStart = `${kStart}-01-01`;
          const overrideEnd = `${kEnd}-12-31`;
          if (startDate >= overrideStart && startDate <= overrideEnd) {
            for (const [pattern, party] of rules) {
              if (pattern.test(positionTitle)) return party;
            }
            break;
          }
        }
      }
      return period.party;
    }
  }

  return "Desconegut";
}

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

function sqlDate(s: string | null | undefined): string {
  if (!s || s === "NA") return "NULL";
  // ISO format: 2024-08-12T00:00:00.000
  const iso = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (iso) return `'${iso[1]}'`;
  // DD/MM/YYYY
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return `'${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}'`;
  return "NULL";
}

function extractISODate(s: string | null | undefined): string | null {
  if (!s) return null;
  const iso = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return iso ? iso[1] : null;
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
// Step 1: Fetch
// ---------------------------------------------------------------------------
async function fetchAllRecords(): Promise<any[]> {
  console.log(
    "\n=== Step 1: Fetch SODA dataset ej77-hz8x (històric consellers) ===\n"
  );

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
// Step 3: Summary
// ---------------------------------------------------------------------------
function printSummary(records: any[]): void {
  console.log("\n=== Summary Stats ===\n");

  const uniqueNames = new Set<string>();
  for (const r of records) {
    const parts: string[] = [];
    if (r.nom) parts.push(r.nom);
    if (r.primer_cognom) parts.push(r.primer_cognom);
    if (r.segon_cognom) parts.push(r.segon_cognom);
    if (parts.length > 0) {
      uniqueNames.add(normalizeName(parts.join(" ")));
    }
  }
  console.log(`  Total records: ${records.length}`);
  console.log(`  Unique people: ${uniqueNames.size}`);

  // Position type breakdown
  const byType = new Map<string, number>();
  for (const r of records) {
    const t = r.tipus_de_c_rrec || "unknown";
    byType.set(t, (byType.get(t) || 0) + 1);
  }
  console.log(`  By position type:`);
  for (const [t, c] of [...byType.entries()].sort((a, b) => b[1] - a[1])) {
    console.log(`    ${t}: ${c}`);
  }

  // Date range
  const startDates = records
    .map((r) => extractISODate(r.data_inici_de_l_ocupaci))
    .filter((d): d is string => d !== null)
    .sort();
  if (startDates.length > 0) {
    console.log(
      `  Date range: ${startDates[0]} to ${startDates[startDates.length - 1]}`
    );
  }

  // Party assignment preview
  const byParty = new Map<string, number>();
  for (const r of records) {
    const startDate = extractISODate(r.data_inici_de_l_ocupaci);
    const party = resolveParty(startDate, r.nomenclatura_del_c_rrec);
    byParty.set(party, (byParty.get(party) || 0) + 1);
  }
  console.log(`  Party assignment (by govern period):`);
  for (const [p, c] of [...byParty.entries()].sort((a, b) => b[1] - a[1])) {
    console.log(`    ${p}: ${c}`);
  }

  // DOGC URL coverage
  const withUrl = records.filter(
    (r) => r.url && typeof r.url === "object" && r.url.url
  ).length;
  console.log(
    `  DOGC URLs: ${withUrl}/${records.length} (${((withUrl / records.length) * 100).toFixed(0)}%)`
  );

  if (records.length > 0) {
    console.log(
      `  Fields available: ${Object.keys(records[0]).sort().join(", ")}`
    );
  }
}

// ---------------------------------------------------------------------------
// Step 4: Upsert politicians and positions
// ---------------------------------------------------------------------------
function upsertPoliticians(records: any[]): void {
  console.log(
    "\n=== Step 4: Upsert politicians and positions ===\n"
  );

  if (FETCH_ONLY) {
    console.log("  --fetch-only: skipping DB updates.");
    return;
  }

  // Build name_normalized → politician lookup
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
    console.log(`  Politician lookup: ${nameMap.size} unique normalized names`);
  }

  const insertStatements: string[] = [];
  const positionStatements: string[] = [];
  let matched = 0;
  let newPoliticians = 0;

  for (const row of records) {
    const parts: string[] = [];
    if (row.nom) parts.push(row.nom);
    if (row.primer_cognom) parts.push(row.primer_cognom);
    if (row.segon_cognom) parts.push(row.segon_cognom);
    const fullName = parts.join(" ");
    if (!fullName) continue;

    const nameNorm = normalizeName(fullName);
    const startDate = extractISODate(row.data_inici_de_l_ocupaci);
    const endDate = extractISODate(row.data_fi_de_l_ocupaci);
    const positionTitle = row.nomenclatura_del_c_rrec || row.tipus_de_c_rrec || null;
    const party = resolveParty(startDate, positionTitle);
    const dogcUrl =
      row.url && typeof row.url === "object" ? row.url.url : null;

    const existing = nameMap.get(nameNorm);

    if (existing) {
      matched++;

      positionStatements.push(
        `INSERT INTO politician_positions (politician_id, position, department, start_date, end_date, salary_eur, source) VALUES ('${escapeSQL(existing)}', ${sqlStr(positionTitle)}, ${sqlStr(row.tipus_de_c_rrec)}, ${sqlDate(row.data_inici_de_l_ocupaci)}, ${sqlDate(row.data_fi_de_l_ocupaci)}, NULL, 'historic_consellers') ON CONFLICT (politician_id, source, COALESCE(position,''), COALESCE(start_date, '1900-01-01')) DO NOTHING;`
      );
    } else {
      newPoliticians++;

      insertStatements.push(
        `INSERT INTO politicians (name, name_normalized, source, position, department, party, sex, appointment_date, cessation_date, peer_group) VALUES (${sqlStr(fullName)}, ${sqlStr(nameNorm)}, 'historic_consellers', ${sqlStr(positionTitle)}, ${sqlStr(row.tipus_de_c_rrec)}, ${sqlStr(party)}, ${sqlStr(row.sexe === "Home" ? "H" : row.sexe === "Dona" ? "D" : null)}, ${sqlDate(row.data_inici_de_l_ocupaci)}, ${sqlDate(row.data_fi_de_l_ocupaci)}, ${sqlStr(row.tipus_de_c_rrec === "Presidència" ? "President" : "Conseller")}) ON CONFLICT (name_normalized, source) DO NOTHING;`
      );
    }
  }

  console.log(`  Matched existing: ${matched}`);
  console.log(`  New politicians: ${newPoliticians}`);

  // Execute politician inserts
  if (insertStatements.length > 0) {
    console.log(`\n  Inserting ${insertStatements.length} new politicians...`);
    executeBatch(insertStatements);
  }

  // Insert positions for new politicians (need their IDs)
  if (!DRY_RUN && newPoliticians > 0) {
    console.log(`\n  Re-querying new politician IDs for positions...`);
    const newRows = rows(
      `SELECT name_normalized, id FROM politicians WHERE source = 'historic_consellers'`
    );
    const newMap = new Map<string, string>();
    for (const r of newRows) {
      newMap.set(r[0], r[1]);
    }

    for (const row of records) {
      const parts: string[] = [];
      if (row.nom) parts.push(row.nom);
      if (row.primer_cognom) parts.push(row.primer_cognom);
      if (row.segon_cognom) parts.push(row.segon_cognom);
      const fullName = parts.join(" ");
      if (!fullName) continue;

      const nameNorm = normalizeName(fullName);
      if (nameMap.has(nameNorm)) continue; // Already handled above

      const pid = newMap.get(nameNorm);
      if (!pid) continue;

      const positionTitle = row.nomenclatura_del_c_rrec || row.tipus_de_c_rrec || null;

      positionStatements.push(
        `INSERT INTO politician_positions (politician_id, position, department, start_date, end_date, salary_eur, source) VALUES ('${escapeSQL(pid)}', ${sqlStr(positionTitle)}, ${sqlStr(row.tipus_de_c_rrec)}, ${sqlDate(row.data_inici_de_l_ocupaci)}, ${sqlDate(row.data_fi_de_l_ocupaci)}, NULL, 'historic_consellers') ON CONFLICT (politician_id, source, COALESCE(position,''), COALESCE(start_date, '1900-01-01')) DO NOTHING;`
      );
    }
  }

  // Execute positions
  if (positionStatements.length > 0) {
    console.log(`\n  Inserting ${positionStatements.length} positions...`);
    executeBatch(positionStatements);
  }

  // Verification
  if (!DRY_RUN) {
    const totalNew = runSQL(
      "SELECT COUNT(*) FROM politicians WHERE source = 'historic_consellers';"
    );
    const totalPos = runSQL(
      "SELECT COUNT(*) FROM politician_positions WHERE source = 'historic_consellers';"
    );
    console.log(`\n  Verification:`);
    console.log(`    Politicians with source='historic_consellers': ${totalNew}`);
    console.log(`    Positions with source='historic_consellers': ${totalPos}`);
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main(): Promise<void> {
  console.log("=== Sync SODA Històric Consellers (ej77-hz8x) ===");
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
