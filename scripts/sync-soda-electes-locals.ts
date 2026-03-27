/**
 * sync-soda-electes-locals.ts
 *
 * Imports elected officials from SODA dataset nm3n-3vbj
 * (Composicio dels plens d'ajuntaments, consells comarcals i diputacions).
 *
 * 10,591 elected officials across 947 municipalities + comarques + diputacions.
 * Replaces the fragile HTML scraping of sync-diputacio-bcn.ts.
 *
 * Usage:
 *   npx tsx scripts/sync-soda-electes-locals.ts              # fetch + import
 *   npx tsx scripts/sync-soda-electes-locals.ts --dry-run    # preview only
 *   npx tsx scripts/sync-soda-electes-locals.ts --fetch-only # save raw, skip DB
 */

import { execSync } from "child_process";
import * as fs from "fs";
import * as path from "path";
import { normalizeName, toDisplayCase } from "./lib/normalize";
import { matchParty } from "./lib/party-matcher";

const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const FETCH_ONLY = args.includes("--fetch-only");

const BASE_URL =
  "https://analisi.transparenciacatalunya.cat/resource/nm3n-3vbj.json";
const PAGE_SIZE = 1000;

const DATA_DIR = path.join(process.cwd(), "internal", "raw-political-data");
const OUTPUT_FILE = path.join(DATA_DIR, "soda_electes_locals.json");
const PSQL_PREFIX =
  "docker exec supabase_db_Menjometre psql -U postgres -t -A -F '|'";

// ---------------------------------------------------------------------------
// SQL helpers (same pattern as sync-soda-directius-publics.ts)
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
  if (s == null || s === "") return "NULL";
  return `'${escapeSQL(s)}'`;
}

function runSQL(sql: string): string {
  if (DRY_RUN) return "";
  try {
    return execSync(`${PSQL_PREFIX} -c ${shellQuote(sql)}`, {
      encoding: "utf-8",
      timeout: 120_000,
      maxBuffer: 50 * 1024 * 1024,
    }).trim();
  } catch (e: any) {
    console.error(`SQL error: ${e.stderr?.slice(0, 300) || e.message}`);
    throw e;
  }
}

function rows(sql: string): string[][] {
  const raw = runSQL(sql);
  if (!raw) return [];
  return raw.split("\n").filter(Boolean).map((l) => l.split("|"));
}

// ---------------------------------------------------------------------------
// SODA API types
// ---------------------------------------------------------------------------
interface SodaElecte {
  codi_10?: string;
  nom_ens: string;
  codi_tipus_ens?: string;
  tipus_ens?: string;
  nom: string;
  carrec: string;
  area?: string;
  partit_politic?: string;
  ordre?: string;
  data_nomenament?: string;
  comarca?: string;
}

// ---------------------------------------------------------------------------
// Map carrec to peer_group
// ---------------------------------------------------------------------------
function mapPeerGroup(carrec: string): string {
  const c = carrec.toLowerCase();
  if (/alcald/.test(c)) return "Alcalde";
  if (/president/.test(c) && !/vice/.test(c)) return "President";
  if (/tinent/.test(c)) return "Tinent d'Alcalde";
  return "Regidor";
}

// ---------------------------------------------------------------------------
// Fetch all elected officials from SODA API
// ---------------------------------------------------------------------------
async function fetchAll(): Promise<SodaElecte[]> {
  const all: SodaElecte[] = [];
  let offset = 0;

  console.log("Fetching from SODA API...");
  while (true) {
    const url = `${BASE_URL}?$limit=${PAGE_SIZE}&$offset=${offset}&$order=nom_ens,ordre`;
    const resp = await fetch(url, {
      headers: { "User-Agent": "Menjometre/1.0 (https://menjometre.cat)" },
    });
    if (!resp.ok) {
      console.error(`  HTTP ${resp.status} at offset ${offset}`);
      break;
    }
    const batch: SodaElecte[] = await resp.json();
    if (batch.length === 0) break;
    all.push(...batch);
    console.log(`  Fetched ${all.length} records (offset=${offset})`);
    if (batch.length < PAGE_SIZE) break;
    offset += PAGE_SIZE;
  }

  return all;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  console.log(`\n${"=".repeat(60)}`);
  console.log(`sync-soda-electes-locals.ts ${DRY_RUN ? "(DRY RUN)" : FETCH_ONLY ? "(FETCH ONLY)" : ""}`);
  console.log(`${"=".repeat(60)}`);

  // Step 1: Fetch
  console.log("\n=== Step 1: Fetch from SODA API ===");
  const electes = await fetchAll();
  console.log(`  Total: ${electes.length} elected officials`);

  // Save raw
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(OUTPUT_FILE, JSON.stringify(electes, null, 2));
  console.log(`  Saved to ${OUTPUT_FILE}`);

  if (FETCH_ONLY) {
    console.log("\n  --fetch-only: skipping DB import.");
    return;
  }

  // Stats
  const byCarrec = new Map<string, number>();
  const entities = new Set<string>();
  for (const e of electes) {
    byCarrec.set(e.carrec, (byCarrec.get(e.carrec) || 0) + 1);
    entities.add(e.nom_ens);
  }
  console.log(`\n  Entities: ${entities.size}`);
  console.log("  By position:");
  for (const [pos, cnt] of [...byCarrec.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10)) {
    console.log(`    ${pos}: ${cnt}`);
  }

  // Step 2: Load existing politicians
  console.log("\n=== Step 2: Loading existing politicians ===");
  const dbRows = rows("SELECT id, name_normalized FROM politicians WHERE name_normalized IS NOT NULL");
  const existingNames = new Map<string, string>();
  for (const r of dbRows) {
    if (r[1] && r[0] && !existingNames.has(r[1])) {
      existingNames.set(r[1], r[0]);
    }
  }
  console.log(`  Existing politicians: ${existingNames.size}`);

  // Step 3: Load entity name → id mapping
  console.log("\n=== Step 3: Loading entity name mapping ===");
  const entityRows = rows(`
    SELECT id, upper(public.immutable_unaccent(name))
    FROM entities WHERE name IS NOT NULL
  `);
  const entityNameMap = new Map<string, string>();
  for (const r of entityRows) {
    if (r[0] && r[1] && !entityNameMap.has(r[1])) {
      entityNameMap.set(r[1], r[0]);
    }
  }
  console.log(`  Entity names loaded: ${entityNameMap.size}`);

  // Helper: normalize entity name for matching (strip accents + uppercase, matching DB's immutable_unaccent)
  function normalizeEntityName(name: string | undefined | null): string {
    if (!name) return "";
    return name
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toUpperCase();
  }

  // Step 4: Process records
  console.log("\n=== Step 4: Processing records ===");
  const newPoliticianSQLs: string[] = [];
  const positionSQLs: string[] = [];
  let matched = 0;
  let newCount = 0;
  let entityMatched = 0;
  let entityUnmatched = 0;
  const unmatchedEntities = new Set<string>();

  for (const e of electes) {
    // Parse name: SODA gives UPPERCASE with diacritics
    if (!e.nom) continue;
    const displayName = toDisplayCase(e.nom);
    const nameNorm = normalizeName(e.nom);
    if (nameNorm.length < 3) continue;

    // Party matching
    const { party, party_raw } = matchParty(e.partit_politic || "");
    const peerGroup = mapPeerGroup(e.carrec || "");

    // Entity matching
    const entityNorm = normalizeEntityName(e.nom_ens || "");
    const entityId = entityNameMap.get(entityNorm) || null;
    if (entityId) { entityMatched++; } else { entityUnmatched++; unmatchedEntities.add(e.nom_ens); }

    // Start date
    const startDate = e.data_nomenament?.split("T")[0] || "2023-06-17";

    // Check if politician exists
    let politicianId = existingNames.get(nameNorm);

    if (politicianId) {
      matched++;
      // Update party_raw if not set
      positionSQLs.push(
        `UPDATE politicians SET party_raw = ${sqlStr(party_raw)} WHERE id = '${politicianId}' AND party_raw IS NULL;`
      );
    } else {
      newCount++;
      newPoliticianSQLs.push(
        `INSERT INTO politicians (id, name, name_normalized, source, party, party_raw, peer_group, position, department, appointment_date)
         SELECT gen_random_uuid(), ${sqlStr(displayName)}, ${sqlStr(nameNorm)}, 'electes_locals', ${sqlStr(party)}, ${sqlStr(party_raw)}, ${sqlStr(peerGroup)}, ${sqlStr(e.carrec || "")}, ${sqlStr(e.nom_ens || "")}, '${startDate}'
         WHERE NOT EXISTS (SELECT 1 FROM politicians WHERE name_normalized = ${sqlStr(nameNorm)} AND source = 'electes_locals')
         RETURNING id, name_normalized;`
      );
    }

    // Position insert (uses politician lookup by name_normalized)
    positionSQLs.push(
      `INSERT INTO politician_positions (politician_id, position, department, start_date, source${entityId ? ", entity_id" : ""})
       SELECT p.id, ${sqlStr(e.carrec)}, ${sqlStr(e.nom_ens)}, '${startDate}', 'electes_locals'${entityId ? `, '${entityId}'` : ""}
       FROM politicians p WHERE p.name_normalized = ${sqlStr(nameNorm)} LIMIT 1
       ON CONFLICT (politician_id, source, COALESCE(position,''), COALESCE(start_date, '1900-01-01')) DO NOTHING;`
    );
  }

  console.log(`  Matched existing: ${matched}`);
  console.log(`  New politicians: ${newCount}`);
  console.log(`  Entity matched: ${entityMatched}/${entityMatched + entityUnmatched} (${((entityMatched / (entityMatched + entityUnmatched)) * 100).toFixed(1)}%)`);
  if (unmatchedEntities.size > 0 && unmatchedEntities.size <= 20) {
    console.log("  Unmatched entities:");
    for (const name of unmatchedEntities) console.log(`    - ${name}`);
  } else if (unmatchedEntities.size > 20) {
    console.log(`  ${unmatchedEntities.size} unmatched entities (showing first 10):`);
    let i = 0;
    for (const name of unmatchedEntities) {
      if (i++ >= 10) break;
      console.log(`    - ${name}`);
    }
  }

  if (DRY_RUN) {
    console.log("\n  [DRY RUN] Would insert politicians and positions.");
    return;
  }

  // Step 5: Execute new politician inserts
  console.log("\n=== Step 5: Creating new politicians ===");
  const BATCH_SIZE = 50;
  let created = 0;
  for (let i = 0; i < newPoliticianSQLs.length; i += BATCH_SIZE) {
    const batch = newPoliticianSQLs.slice(i, i + BATCH_SIZE).join("\n");
    try {
      const result = runSQL(batch);
      const lines = result.split("\n").filter(Boolean);
      created += lines.length;
      // Add new politicians to the lookup
      for (const line of lines) {
        const [id, nameNorm] = line.split("|");
        if (id && nameNorm) existingNames.set(nameNorm, id);
      }
    } catch {
      // Fallback: one by one
      for (const sql of newPoliticianSQLs.slice(i, i + BATCH_SIZE)) {
        try {
          const r = runSQL(sql);
          if (r) { created++; const [id, nm] = r.split("|"); if (id && nm) existingNames.set(nm, id); }
        } catch { /* dedup conflict */ }
      }
    }
    if ((i + BATCH_SIZE) % 500 === 0) console.log(`  Progress: ${Math.min(i + BATCH_SIZE, newPoliticianSQLs.length)}/${newPoliticianSQLs.length}`);
  }
  console.log(`  Created: ${created} new politicians`);

  // Step 6: Insert positions
  console.log("\n=== Step 6: Inserting positions ===");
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

  // Step 7: Re-run is_institutional backfill
  // Uses sorted-token matching to handle BORME surname-first order
  console.log("\n=== Step 7: Backfilling is_institutional ===");
  runSQL("UPDATE entity_connections SET is_institutional = FALSE WHERE is_institutional = TRUE;");
  const instResult = runSQL(`
    UPDATE entity_connections ec SET is_institutional = TRUE
    WHERE ec.connection_type IN ('shared_person', 'borme_shared_admin')
    AND EXISTS (
      SELECT 1 FROM politicians p
      WHERE array(SELECT unnest(string_to_array(p.name_normalized, ' ')) ORDER BY 1)
          = array(SELECT unnest(string_to_array(ec.detail, ' ')) ORDER BY 1)
    );
  `);
  console.log(`  ${instResult}`);

  // Step 8: Verification
  console.log("\n=== Step 8: Verification ===");
  const totalPol = rows("SELECT COUNT(*) FROM politicians")[0]?.[0];
  const electesPol = rows("SELECT COUNT(*) FROM politicians WHERE source = 'electes_locals'")[0]?.[0];
  const electesPos = rows("SELECT COUNT(*) FROM politician_positions WHERE source = 'electes_locals'")[0]?.[0];
  const posWithEntity = rows("SELECT COUNT(*) FROM politician_positions WHERE source = 'electes_locals' AND entity_id IS NOT NULL")[0]?.[0];
  const instCount = rows("SELECT COUNT(*) FROM entity_connections WHERE is_institutional = TRUE")[0]?.[0];
  console.log(`  Total politicians: ${totalPol}`);
  console.log(`  Electes locals politicians: ${electesPol}`);
  console.log(`  Electes locals positions: ${electesPos}`);
  console.log(`  Positions with entity_id: ${posWithEntity}`);
  console.log(`  Institutional connections: ${instCount}`);

  // Party distribution
  const partyDist = rows(`
    SELECT party, COUNT(*) FROM politicians WHERE source = 'electes_locals'
    GROUP BY party ORDER BY COUNT(*) DESC LIMIT 15
  `);
  console.log("\n  Party distribution:");
  for (const r of partyDist) console.log(`    ${r[0]}: ${r[1]}`);

  // Sanity check: no regidor managing >1B EUR
  const sanity = rows(`
    SELECT pp.position, pp.department, e.name, e.total_public_funds
    FROM politician_positions pp JOIN entities e ON e.id = pp.entity_id
    WHERE pp.source = 'electes_locals' AND e.total_public_funds > 1e9
    ORDER BY e.total_public_funds DESC LIMIT 5
  `);
  if (sanity.length > 0) {
    console.log("\n  WARNING: Elected officials linked to >1B EUR entities:");
    for (const r of sanity) console.log(`    ${r[0]} at ${r[1]} → ${r[2]} (${r[3]})`);
  }

  // Marc Aloy check
  const aloy = rows(`
    SELECT p.name, p.party, pp.position, pp.department
    FROM politician_positions pp JOIN politicians p ON p.id = pp.politician_id
    WHERE p.name_normalized LIKE '%ALOY%' AND pp.source = 'electes_locals'
  `);
  if (aloy.length > 0) {
    console.log("\n  Marc Aloy check:");
    for (const r of aloy) console.log(`    ${r[0]} (${r[1]}) — ${r[2]} at ${r[3]}`);
  } else {
    console.log("\n  WARNING: Marc Aloy NOT found in import!");
  }

  console.log(`\n${"=".repeat(60)}\nDone.\n${"=".repeat(60)}`);
}

main().catch((e) => {
  console.error(`Fatal: ${e.message}`);
  process.exit(1);
});
