/**
 * sync-diputacio-bcn.ts
 *
 * Phase 3: Import elected officials from Barcelona province via Diputació de Barcelona API.
 * Creates new politicians for those not in DB, adds positions for all.
 *
 * Only stores PUBLIC data relevant to transparency: name, position, party, municipality.
 * Does NOT store personal addresses, GPS coordinates, or postal codes.
 *
 * Usage:
 *   npx tsx scripts/sync-diputacio-bcn.ts              # fetch + import
 *   npx tsx scripts/sync-diputacio-bcn.ts --dry-run    # show what would be done
 *   npx tsx scripts/sync-diputacio-bcn.ts --fetch-only # fetch + save, skip DB
 */

import { execSync } from "child_process";
import * as fs from "fs";
import * as path from "path";
import { normalizeName } from "./lib/normalize";

const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const FETCH_ONLY = args.includes("--fetch-only");

const API_BASE = "https://do.diba.cat/api/dataset/electes/format/json";
const DATA_DIR = path.join(process.cwd(), "internal", "raw-political-data");
const OUTPUT_FILE = path.join(DATA_DIR, "diputacio_bcn_electes.json");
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
  if (DRY_RUN || FETCH_ONLY) return "";
  try {
    return execSync(`${PSQL_PREFIX} -c ${shellQuote(sql)}`, {
      encoding: "utf-8",
      timeout: 120_000,
      maxBuffer: 50 * 1024 * 1024,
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

// ---------------------------------------------------------------------------
// Fetch API with pagination
// ---------------------------------------------------------------------------
interface DibaElecte {
  electe_id: string;
  nom: string;
  cognom1_persona: string;
  cognom2_persona: string;
  carrec_persona: string;
  sigles_partit_politic: string;
  sexe: string;
  municipi_nom: string;
  ine: string;
}

/**
 * Fetch all elected officials by paginating through the HTML graella.
 * The JSON API has a hard limit of 1000 records, but the HTML graella
 * paginates correctly with start_item in increments of 50.
 * Total: ~3,800 records across ~76 pages.
 */
async function fetchAllElectes(): Promise<DibaElecte[]> {
  const GRAELLA_BASE = "https://do.diba.cat/data/ds/electes/graella";
  const PAGE_SIZE = 50;
  const all: DibaElecte[] = [];
  const seen = new Set<string>();
  let startItem = 0;
  let emptyPages = 0;

  while (emptyPages < 2) {
    const url = `${GRAELLA_BASE}?start_item=${startItem}`;
    console.log(`  Fetching page ${startItem / PAGE_SIZE + 1} (start_item=${startItem})...`);

    const response = await fetch(url, {
      headers: { "User-Agent": "Menjometre/1.0 (https://menjometre.cat)" },
    });
    if (!response.ok) {
      console.error(`  HTTP error: ${response.status}`);
      break;
    }

    const html = await response.text();

    // Parse HTML table rows
    const rows = html.split("<tr>");
    let newInPage = 0;

    for (const row of rows) {
      if (!row.includes("detall/electe_")) continue;

      // Extract all <td> contents
      const cellMatches = row.match(/<td[^>]*>\s*([\s\S]*?)\s*<\/td>/g);
      if (!cellMatches || cellMatches.length < 7) continue;

      const cells = cellMatches.map((c) =>
        c.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&#039;/g, "'").replace(/&quot;/g, '"').trim()
      );

      const electeId = cells[1]?.trim();
      if (!electeId || seen.has(electeId)) continue;
      seen.add(electeId);
      newInPage++;

      // Extract municipality from INE in the electe_id: electe_XXXXX_INEEE_N
      const ineMatch = electeId.match(/electe_\d+_(\d{5})_/);
      const ine = ineMatch?.[1] ?? "";

      // Parse party: format is "INEEE// PARTY NAME (SIGLES)"
      const partitRaw = cells[7]?.trim() ?? "";
      // Extract sigles from parentheses, or use the whole string
      const siglesMatch = partitRaw.match(/\(([^)]+)\)\s*$/);
      const sigles = siglesMatch?.[1]?.trim() ?? partitRaw.replace(/^\d+\/\/\s*/, "").trim();

      all.push({
        electe_id: electeId,
        nom: cells[2]?.trim() ?? "",
        cognom1_persona: cells[3]?.trim() ?? "",
        cognom2_persona: cells[4]?.trim() ?? "",
        carrec_persona: cells[5]?.trim() ?? "",
        sigles_partit_politic: sigles,
        sexe: "", // Not available in graella HTML
        municipi_nom: "", // Will be resolved from INE later
        ine,
      });
    }

    console.log(`    → ${newInPage} new (${all.length} total)`);
    if (newInPage === 0) {
      emptyPages++;
    } else {
      emptyPages = 0;
    }
    startItem += PAGE_SIZE;

    // Rate limit: 300ms between pages
    await new Promise((r) => setTimeout(r, 300));
  }

  // Resolve municipality names from INE codes via JSON API (first 1000 has this data)
  console.log("  Resolving municipality names from INE codes...");
  const ineToMuni = new Map<string, string>();
  try {
    const jsonResp = await fetch(`${API_BASE}`, {
      headers: { "User-Agent": "Menjometre/1.0" },
    });
    const jsonData = await jsonResp.json();
    for (const e of jsonData.elements ?? []) {
      for (const ineData of e.codi_ine_persona ?? []) {
        if (ineData.ine && ineData.municipi_nom) {
          ineToMuni.set(ineData.ine, ineData.municipi_nom);
        }
      }
    }
  } catch { /* ignore */ }

  // Apply municipality names
  for (const e of all) {
    if (!e.municipi_nom && e.ine) {
      e.municipi_nom = ineToMuni.get(e.ine) ?? "";
    }
  }

  const withMuni = all.filter((e) => e.municipi_nom).length;
  console.log(`  Municipality names resolved: ${withMuni}/${all.length}`);

  return all;
}

// ---------------------------------------------------------------------------
// Map positions to peer_group
// ---------------------------------------------------------------------------
function mapPeerGroup(carrec: string): string {
  const c = carrec.toLowerCase();
  if (/alcald[ea]/.test(c)) return "Alcalde";
  if (/tinent/.test(c)) return "Regidor";
  if (/regidor/.test(c)) return "Regidor";
  return "Regidor";
}

// Current mandate dates (approximate)
const MANDATE_DATES = {
  current: { start: "2023-06-17", end: null },
  // historic mandates for CSV import
  "2019-2023": { start: "2019-06-15", end: "2023-06-17" },
  "2015-2019": { start: "2015-06-13", end: "2019-06-15" },
  "2011-2015": { start: "2011-06-11", end: "2015-06-13" },
  "2007-2011": { start: "2007-06-16", end: "2011-06-11" },
  "2003-2007": { start: "2003-06-14", end: "2007-06-16" },
};

// ---------------------------------------------------------------------------
// Normalize party names to our canonical names
// ---------------------------------------------------------------------------
function normalizeParty(sigles: string): string {
  const s = sigles.toUpperCase().trim();
  if (/^PSC|PSOE|PSC-PSOE|SOCIALISTA/.test(s)) return "PSC";
  if (/^ERC/.test(s)) return "ERC";
  if (/^JUNTS|JxCAT|JXCAT/.test(s)) return "Junts";
  if (/^CIU|CiU|CONV.*UNIO/.test(s)) return "CiU";
  if (/^PP$/.test(s)) return "PP";
  if (/^VOX/.test(s)) return "VOX";
  if (/^C'?S$|CIUDADANOS|CIUTADANS/.test(s)) return "Cs";
  if (/^CUP/.test(s)) return "CUP";
  if (/^ICV|INICIATIVA/.test(s)) return "ICV";
  if (/^COMUNS|PODEM|EN\s*COM/.test(s)) return "Comuns";
  if (/^CDC|CONVERG/.test(s)) return "CDC";
  if (/^PDECAT/.test(s)) return "PDeCAT";
  if (/^ALIANCA|ALIAN/.test(s)) return "Aliança Catalana";
  return sigles.trim() || "Independent";
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  console.log(
    `\n${"=".repeat(60)}\nsync-diputacio-bcn.ts ${DRY_RUN ? "(DRY RUN)" : FETCH_ONLY ? "(FETCH ONLY)" : ""}\n${"=".repeat(60)}`
  );

  // Step 1: Fetch from API
  console.log("\n=== Step 1: Fetching from Diputació de Barcelona API ===");
  const electes = await fetchAllElectes();
  console.log(`\n  Total elected officials: ${electes.length}`);

  // Save raw data
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(OUTPUT_FILE, JSON.stringify(electes, null, 2));
  console.log(`  Saved to ${OUTPUT_FILE}`);

  if (FETCH_ONLY) {
    console.log("\n  --fetch-only: skipping DB import.");
    return;
  }

  // Stats
  const byPosition = new Map<string, number>();
  const byParty = new Map<string, number>();
  const municipalities = new Set<string>();
  for (const e of electes) {
    byPosition.set(e.carrec_persona, (byPosition.get(e.carrec_persona) || 0) + 1);
    const party = normalizeParty(e.sigles_partit_politic);
    byParty.set(party, (byParty.get(party) || 0) + 1);
    municipalities.add(e.municipi_nom);
  }

  console.log(`\n  Municipalities: ${municipalities.size}`);
  console.log("  By position:");
  for (const [pos, count] of [...byPosition.entries()].sort((a, b) => b[1] - a[1])) {
    console.log(`    ${pos}: ${count}`);
  }
  console.log("  By party (top 10):");
  for (const [party, count] of [...byParty.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10)) {
    console.log(`    ${party}: ${count}`);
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

  // Step 3: Match and prepare inserts
  console.log("\n=== Step 3: Matching and preparing inserts ===");
  let matched = 0;
  let newPoliticians = 0;
  const newPoliticianSQLs: string[] = [];
  const positionSQLs: string[] = [];

  for (const e of electes) {
    const fullName = `${e.nom} ${e.cognom1_persona}${e.cognom2_persona ? " " + e.cognom2_persona : ""}`;
    const nameNorm = normalizeName(fullName);
    const party = normalizeParty(e.sigles_partit_politic);
    const peerGroup = mapPeerGroup(e.carrec_persona);

    let politicianId = existingNames.get(nameNorm);

    if (politicianId) {
      matched++;
    } else {
      // Create new politician
      newPoliticians++;
      const idSql = `gen_random_uuid()`;
      newPoliticianSQLs.push(
        `INSERT INTO politicians (id, name, name_normalized, source, party, peer_group, position, department, sex, appointment_date)
         VALUES (${idSql}, ${sqlStr(fullName)}, ${sqlStr(nameNorm)}, 'diputacio_bcn', ${sqlStr(party)}, ${sqlStr(peerGroup)}, ${sqlStr(e.carrec_persona)}, ${sqlStr(e.municipi_nom)}, ${sqlStr(e.sexe === "H" ? "H" : e.sexe === "D" ? "D" : null)}, '${MANDATE_DATES.current.start}')
         ON CONFLICT (name_normalized, source) DO NOTHING
         RETURNING id, name_normalized;`
      );
    }

    // Position insert (will use politician_id lookup later)
    positionSQLs.push(
      `INSERT INTO politician_positions (politician_id, position, department, start_date, end_date, salary_eur, source)
       SELECT p.id, ${sqlStr(e.carrec_persona)}, ${sqlStr(e.municipi_nom)}, '${MANDATE_DATES.current.start}', NULL, NULL, 'diputacio_bcn'
       FROM politicians p WHERE p.name_normalized = ${sqlStr(nameNorm)} AND p.source = CASE WHEN EXISTS (SELECT 1 FROM politicians WHERE name_normalized = ${sqlStr(nameNorm)} AND source != 'diputacio_bcn') THEN (SELECT source FROM politicians WHERE name_normalized = ${sqlStr(nameNorm)} AND source != 'diputacio_bcn' LIMIT 1) ELSE 'diputacio_bcn' END
       LIMIT 1
       ON CONFLICT (politician_id, source, COALESCE(position,''), COALESCE(start_date, '1900-01-01')) DO NOTHING;`
    );
  }

  console.log(`  Matched existing: ${matched}`);
  console.log(`  New politicians: ${newPoliticians}`);

  // Step 4: Execute inserts
  if (!DRY_RUN) {
    console.log("\n=== Step 4: Creating new politicians ===");
    const BATCH_SIZE = 50;
    let created = 0;

    for (let i = 0; i < newPoliticianSQLs.length; i += BATCH_SIZE) {
      const batch = newPoliticianSQLs.slice(i, i + BATCH_SIZE).join("\n");
      try {
        const result = runSQL(batch);
        // Count lines returned (each RETURNING gives a line)
        created += (result.match(/\n/g) || []).length + (result ? 1 : 0);
      } catch {
        // One by one fallback
        for (const sql of newPoliticianSQLs.slice(i, i + BATCH_SIZE)) {
          try { runSQL(sql); created++; } catch { /* dedup conflict */ }
        }
      }
      if ((i + BATCH_SIZE) % 500 === 0) console.log(`  Progress: ${Math.min(i + BATCH_SIZE, newPoliticianSQLs.length)}/${newPoliticianSQLs.length}`);
    }
    console.log(`  Created: ${created} new politicians`);

    // Reload lookup after creating new politicians
    const newDbRows = rows(
      "SELECT id, name_normalized FROM politicians WHERE name_normalized IS NOT NULL"
    );
    existingNames.clear();
    for (const r of newDbRows) {
      if (r[1] && r[0] && !existingNames.has(r[1])) {
        existingNames.set(r[1], r[0]);
      }
    }

    console.log("\n=== Step 5: Inserting positions ===");
    let posInserted = 0;
    for (let i = 0; i < positionSQLs.length; i += BATCH_SIZE) {
      const batch = positionSQLs.slice(i, i + BATCH_SIZE).join("\n");
      try {
        runSQL(batch);
        posInserted += Math.min(BATCH_SIZE, positionSQLs.length - i);
      } catch {
        for (const sql of positionSQLs.slice(i, i + BATCH_SIZE)) {
          try { runSQL(sql); posInserted++; } catch { /* dedup */ }
        }
      }
      if ((i + BATCH_SIZE) % 500 === 0) console.log(`  Progress: ${Math.min(i + BATCH_SIZE, positionSQLs.length)}/${positionSQLs.length}`);
    }
    console.log(`  Positions processed: ${posInserted}`);
  } else {
    console.log("\n  [DRY-RUN] Would create politicians and positions.");
  }

  // Step 6: Verification
  console.log("\n=== Step 6: Verification ===");
  const totalPoliticians = rows("SELECT COUNT(*) FROM politicians");
  const dibaPoliticians = rows("SELECT COUNT(*) FROM politicians WHERE source = 'diputacio_bcn'");
  const dibaPositions = rows("SELECT COUNT(*) FROM politician_positions WHERE source = 'diputacio_bcn'");
  console.log(`  Total politicians: ${totalPoliticians[0]?.[0] ?? "?"}`);
  console.log(`  Diputació BCN politicians: ${dibaPoliticians[0]?.[0] ?? "?"}`);
  console.log(`  Diputació BCN positions: ${dibaPositions[0]?.[0] ?? "?"}`);

  // Sample: alcaldes
  const alcaldes = rows(
    `SELECT p.name, p.party, pp.department FROM politician_positions pp
     JOIN politicians p ON p.id = pp.politician_id
     WHERE pp.source = 'diputacio_bcn' AND pp.position LIKE '%lcald%'
     ORDER BY pp.department LIMIT 10`
  );
  console.log("\n  Sample alcaldes:");
  for (const r of alcaldes) {
    console.log(`    ${r[0]} (${r[1]}) — ${r[2]}`);
  }

  console.log(`\n${"=".repeat(60)}\nDone.\n${"=".repeat(60)}`);
}

main().catch((e) => {
  console.error(`Fatal: ${e.message}`);
  process.exit(1);
});
