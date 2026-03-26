/**
 * sync-congreso.ts
 *
 * Import Catalan deputies from the Congrés dels Diputats open data.
 * Source: https://www.congreso.es/es/opendata/diputados
 * Data fetched via Apify and saved to internal/raw-political-data/congreso_diputados_catalunya.json
 *
 * Usage:
 *   npx tsx scripts/sync-congreso.ts              # import to DB
 *   npx tsx scripts/sync-congreso.ts --dry-run    # show what would be done
 */

import { execSync } from "child_process";
import * as fs from "fs";
import * as path from "path";
import { normalizeName } from "./lib/normalize";
import { batchInsertPositions, type PositionInput } from "./lib/position-upsert";

const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");

const DATA_DIR = path.join(process.cwd(), "internal", "raw-political-data");
const INPUT_FILE = path.join(DATA_DIR, "congreso_diputados_catalunya.json");
const PSQL_PREFIX =
  "docker exec supabase_db_Menjometre psql -U postgres -t -A -F '|'";

function shellQuote(s: string): string {
  const escaped = s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  return `$'${escaped}'`;
}

function runSQL(sql: string): string {
  if (DRY_RUN) return "";
  try {
    return execSync(`${PSQL_PREFIX} -c ${shellQuote(sql)}`, {
      encoding: "utf-8",
      timeout: 60_000,
    }).trim();
  } catch (e: any) {
    console.error(`SQL error: ${e.stderr?.slice(0, 200) || e.message}`);
    throw e;
  }
}

function rows(sql: string): string[][] {
  const raw = execSync(`${PSQL_PREFIX} -c ${shellQuote(sql)}`, {
    encoding: "utf-8",
    timeout: 60_000,
  }).trim();
  if (!raw) return [];
  return raw.split("\n").filter(Boolean).map((l) => l.split("|"));
}

function sqlStr(s: string | null | undefined): string {
  if (s == null || s === "") return "NULL";
  return `'${s.replace(/'/g, "''")}'`;
}

// Parse Spanish date format DD/MM/YYYY to YYYY-MM-DD
function parseDate(d: string | null): string | null {
  if (!d) return null;
  const m = d.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  return null;
}

// Parse "Apellido1 Apellido2, Nombre" → "Nombre Apellido1 Apellido2"
function parseName(raw: string): string {
  const parts = raw.split(",").map((s) => s.trim());
  if (parts.length >= 2) return `${parts[1]} ${parts[0]}`;
  return raw;
}

// Normalize party from grupo parlamentario
function normalizeParty(grupo: string, formacion: string): string {
  const g = (grupo || formacion || "").toUpperCase();
  if (/SOCIALISTA|PSOE|PSC/.test(g)) return "PSC";
  if (/POPULAR/.test(g)) return "PP";
  if (/VOX/.test(g)) return "VOX";
  if (/CIUDADANOS|CS/.test(g)) return "Cs";
  if (/ESQUERRA|ERC/.test(g)) return "ERC";
  if (/CONVERGENCIA|CIU/.test(g)) return "CiU";
  if (/JUNTS|JXCAT/.test(g)) return "Junts";
  if (/PODEMOS|COMÚ|SUMAR|COMUNS/.test(g)) return "Comuns";
  if (/CUP/.test(g)) return "CUP";
  if (/PDECAT/.test(g)) return "PDeCAT";
  if (/MIXTO/.test(g)) return "Mixt";
  if (/CATALÁN|CATALA/.test(g)) return "CDC";
  return formacion || "Altres";
}

// Legislature date ranges
const CONGRESO_LEGS: Record<string, { start: string; end: string | null }> = {
  "07": { start: "2000-04-05", end: "2004-04-02" },
  "08": { start: "2004-04-02", end: "2008-04-01" },
  "09": { start: "2008-04-01", end: "2011-12-13" },
  "10": { start: "2011-12-13", end: "2015-11-03" },
  "11": { start: "2016-01-13", end: "2016-05-03" },
  "12": { start: "2016-07-19", end: "2019-02-13" },
  "13": { start: "2019-05-21", end: "2019-09-24" },
  "14": { start: "2020-01-03", end: "2023-05-29" },
  // Legislature 15 = current active deputies (separate file)
};

async function main() {
  console.log(
    `\n${"=".repeat(60)}\nsync-congreso.ts ${DRY_RUN ? "(DRY RUN)" : ""}\n${"=".repeat(60)}`
  );

  // Step 1: Load data
  console.log("\n=== Step 1: Loading Congress data ===");
  if (!fs.existsSync(INPUT_FILE)) {
    console.error(`File not found: ${INPUT_FILE}`);
    console.error("Run Apify scraper first to download Congress open data.");
    process.exit(1);
  }
  const rawData = JSON.parse(fs.readFileSync(INPUT_FILE, "utf-8"));
  console.log(`  Catalan deputies loaded: ${rawData.length}`);

  // Deduplicate by name + legislature (same person can appear in data errors)
  const seen = new Set<string>();
  const deputies = rawData.filter((d: any) => {
    const key = `${d.NOMBRE}|${d._legislature}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  console.log(`  After dedup: ${deputies.length}`);

  // Stats
  const byLeg = new Map<string, number>();
  const byProvince = new Map<string, number>();
  for (const d of deputies) {
    byLeg.set(d._legislature, (byLeg.get(d._legislature) || 0) + 1);
    byProvince.set(d.CIRCUNSCRIPCION, (byProvince.get(d.CIRCUNSCRIPCION) || 0) + 1);
  }
  console.log("  By legislature:");
  for (const [leg, count] of [...byLeg.entries()].sort()) {
    console.log(`    Leg ${leg}: ${count}`);
  }
  console.log("  By province:");
  for (const [prov, count] of [...byProvince.entries()].sort()) {
    console.log(`    ${prov}: ${count}`);
  }

  // Step 2: Load existing politicians
  console.log("\n=== Step 2: Loading existing politicians ===");
  const dbRows = rows(
    "SELECT id, name_normalized FROM politicians WHERE name_normalized IS NOT NULL"
  );
  const existingNames = new Map<string, string>();
  for (const r of dbRows) {
    if (r[1] && r[0] && !existingNames.has(r[1])) {
      existingNames.set(r[1], r[0]);
    }
  }
  console.log(`  Existing politicians: ${existingNames.size}`);

  // Step 3: Match and prepare
  console.log("\n=== Step 3: Matching ===");
  let matched = 0;
  let newCreated = 0;
  const positions: PositionInput[] = [];
  const newPoliticianSQLs: string[] = [];
  const uniquePersons = new Map<string, any>(); // nameNorm → first record

  for (const dep of deputies) {
    const fullName = parseName(dep.NOMBRE);
    const nameNorm = normalizeName(fullName);
    const party = normalizeParty(dep.GRUPOPARLAMENTARIO, dep.FORMACIONELECTORAL);
    const leg = dep._legislature;
    const legDates = CONGRESO_LEGS[leg];

    const startDate = parseDate(dep.FECHAALTA) || legDates?.start || null;
    const endDate = parseDate(dep.FECHABAJA) || legDates?.end || null;

    let politicianId = existingNames.get(nameNorm);

    if (!politicianId && !uniquePersons.has(nameNorm)) {
      // Will create new
      uniquePersons.set(nameNorm, { fullName, nameNorm, party });
    }

    if (politicianId) {
      matched++;
      positions.push({
        politician_id: politicianId,
        position: `Diputat/da al Congrés dels Diputats (Leg. ${leg})`,
        department: `Congrés dels Diputats — ${dep.CIRCUNSCRIPCION}`,
        start_date: startDate,
        end_date: endDate,
        salary_eur: null,
        source: "congreso",
      });
    }
  }

  // Create new politicians for unmatched
  for (const [nameNorm, info] of uniquePersons) {
    if (!existingNames.has(nameNorm)) {
      newPoliticianSQLs.push(
        `INSERT INTO politicians (id, name, name_normalized, source, party, peer_group, position, department)
         VALUES (gen_random_uuid(), ${sqlStr(info.fullName)}, ${sqlStr(nameNorm)}, 'congreso', ${sqlStr(info.party)}, 'Diputat al Congrés', 'Diputat/da al Congrés dels Diputats', 'Congrés dels Diputats')
         ON CONFLICT (name_normalized, source) DO NOTHING
         RETURNING id, name_normalized;`
      );
    }
  }

  console.log(`  Matched existing: ${matched}`);
  console.log(`  New politicians to create: ${newPoliticianSQLs.length}`);
  console.log(`  Unique persons: ${uniquePersons.size}`);

  // Step 4: Create new politicians
  if (!DRY_RUN && newPoliticianSQLs.length > 0) {
    console.log("\n=== Step 4: Creating new politicians ===");
    for (const sql of newPoliticianSQLs) {
      try {
        const result = runSQL(sql);
        if (result) {
          const [id, name] = result.split("|");
          existingNames.set(name, id);
          newCreated++;
        }
      } catch { /* dedup conflict */ }
    }
    console.log(`  Created: ${newCreated}`);

    // Now add positions for newly created politicians
    for (const dep of deputies) {
      const fullName = parseName(dep.NOMBRE);
      const nameNorm = normalizeName(fullName);
      const politicianId = existingNames.get(nameNorm);
      const leg = dep._legislature;
      const legDates = CONGRESO_LEGS[leg];

      if (politicianId && !positions.some(p => p.politician_id === politicianId && p.start_date === (parseDate(dep.FECHAALTA) || legDates?.start))) {
        positions.push({
          politician_id: politicianId,
          position: `Diputat/da al Congrés dels Diputats (Leg. ${leg})`,
          department: `Congrés dels Diputats — ${dep.CIRCUNSCRIPCION}`,
          start_date: parseDate(dep.FECHAALTA) || legDates?.start || null,
          end_date: parseDate(dep.FECHABAJA) || legDates?.end || null,
          salary_eur: null,
          source: "congreso",
        });
      }
    }
  }

  // Step 5: Insert positions (simple insert — Congress data doesn't overlap with our sources)
  console.log(`\n=== Step 5: Inserting ${positions.length} positions ===`);
  const inserted = batchInsertPositions(positions, DRY_RUN);
  console.log(`  Inserted: ${inserted}`);

  // Step 6: Verification
  console.log("\n=== Step 6: Verification ===");
  const totalPoliticians = rows("SELECT COUNT(*) FROM politicians");
  const congressPoliticians = rows("SELECT COUNT(*) FROM politicians WHERE source = 'congreso'");
  const congressPositions = rows("SELECT COUNT(*) FROM politician_positions WHERE source = 'congreso'");
  console.log(`  Total politicians: ${totalPoliticians[0]?.[0] ?? "?"}`);
  console.log(`  Congress politicians: ${congressPoliticians[0]?.[0] ?? "?"}`);
  console.log(`  Congress positions: ${congressPositions[0]?.[0] ?? "?"}`);

  // Check known Catalans at Congrés
  const known = rows(
    `SELECT p.name, COUNT(*) as legs FROM politician_positions pp
     JOIN politicians p ON p.id = pp.politician_id
     WHERE pp.source = 'congreso'
     GROUP BY p.name ORDER BY COUNT(*) DESC LIMIT 10`
  );
  console.log("\n  Top Catalan deputies (by legislatures):");
  for (const r of known) {
    console.log(`    ${r[0]}: ${r[1]} legislatures`);
  }

  console.log(`\n${"=".repeat(60)}\nDone.\n${"=".repeat(60)}`);
}

main().catch((e) => {
  console.error(`Fatal: ${e.message}`);
  process.exit(1);
});
