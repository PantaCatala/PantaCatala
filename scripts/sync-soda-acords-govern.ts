/**
 * sync-soda-acords-govern.ts
 *
 * Fetches dataset ub8p-uqwj (Acords del Govern) from analisi.transparenciacatalunya.cat.
 * Filters for appointment decrees ("nomenament") and extracts person names from titles
 * that follow the pattern "nomenament del senyor/de la senyora [Name] com a [Position]".
 *
 * Only ~40 of ~635 appointment decrees contain extractable person names in the title.
 * These are matched against existing politicians and linked via acord_govern_code/url.
 *
 * Usage:
 *   npx tsx scripts/sync-soda-acords-govern.ts              # fetch + update DB
 *   npx tsx scripts/sync-soda-acords-govern.ts --dry-run    # preview only
 *   npx tsx scripts/sync-soda-acords-govern.ts --fetch-only # save raw data, skip DB
 */

import { execSync } from "child_process";
import * as fs from "fs";
import * as path from "path";
import { normalizeName } from "./lib/normalize";

const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const FETCH_ONLY = args.includes("--fetch-only");

const BASE_URL =
  "https://analisi.transparenciacatalunya.cat/resource/ub8p-uqwj.json";
const PAGE_SIZE = 1000;

const DATA_DIR = path.join(process.cwd(), "internal", "raw-political-data");
const OUTPUT_FILE = path.join(DATA_DIR, "soda_acords_govern.json");
const PSQL_PREFIX =
  "docker exec supabase_db_Menjometre psql -U postgres -t -A -F '|'";

// ---------------------------------------------------------------------------
// Helpers (same pattern as other SODA sync scripts)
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

// ---------------------------------------------------------------------------
// SODA fetch
// ---------------------------------------------------------------------------
interface AcordRecord {
  codi?: string;
  departament?: string;
  titol?: string;
  any?: string;
  datasessio?: string;
  document1?: { url?: string };
  tipus_document?: string;
}

async function fetchAllRecords(): Promise<AcordRecord[]> {
  const all: AcordRecord[] = [];
  let offset = 0;

  console.log("Fetching Acords del Govern (nomenaments) from SODA...");

  while (true) {
    const url = `${BASE_URL}?$where=titol like '%25nomenament%25'&$limit=${PAGE_SIZE}&$offset=${offset}&$order=datasessio DESC`;
    const resp = await fetch(url);
    if (!resp.ok) throw new Error(`SODA error ${resp.status}: ${await resp.text()}`);

    const batch: AcordRecord[] = await resp.json();
    if (batch.length === 0) break;

    all.push(...batch);
    offset += batch.length;

    if (batch.length < PAGE_SIZE) break;
  }

  console.log(`  Fetched ${all.length} appointment decrees`);
  return all;
}

// ---------------------------------------------------------------------------
// Parse person name from title
// ---------------------------------------------------------------------------
interface ParsedAppointment {
  name: string;
  position: string;
  acordCode: string | null;
  acordUrl: string | null;
  sessionDate: string; // YYYY-MM-DD
  department: string;
  rawTitle: string;
}

// Patterns:
// "nomenament del senyor Gerard Graells del Bas com a director de ..."
// "nomenament de la senyora Olympia Bover Hidiroglu com a presidenta del ..."
// "nomenament del senyor Joan Garcia i López com a ..."
const NAME_PATTERN =
  /nomenament\s+(?:del\s+senyor|de\s+la\s+senyora)\s+(.+?)\s+com\s+a\s+(.+?)(?:\s+del?\s+|$)/i;

function parseAppointment(r: AcordRecord): ParsedAppointment | null {
  if (!r.titol || !r.datasessio) return null;

  const match = r.titol.match(NAME_PATTERN);
  if (!match) return null;

  const name = match[1].trim();
  const position = match[2].trim();

  // Extract Acord code from title: "Acord GOV/289/2025, de ..."
  const codeMatch = r.titol.match(/Acord\s+(GOV\/\d+\/\d+)/i);
  const acordCode = codeMatch ? codeMatch[1] : null;

  // Parse session date (SODA returns ISO format)
  const sessionDate = r.datasessio.substring(0, 10); // YYYY-MM-DD

  const acordUrl = r.document1?.url || null;

  return {
    name,
    position,
    acordCode,
    acordUrl,
    sessionDate,
    department: r.departament || "",
    rawTitle: r.titol,
  };
}

// ---------------------------------------------------------------------------
// Match against existing politicians
// ---------------------------------------------------------------------------
function matchAndUpdate(parsed: ParsedAppointment[]): void {
  console.log(`\nMatching ${parsed.length} parsed appointments against DB...`);

  let matched = 0;
  let notFound = 0;
  let updated = 0;

  for (const p of parsed) {
    const normalized = normalizeName(p.name);

    // Find politician by normalized name
    const result = runSQL(
      `SELECT id FROM politicians WHERE name_normalized = '${escapeSQL(normalized)}' LIMIT 1`
    );

    if (!result) {
      notFound++;
      console.log(`  ✗ Not found: ${p.name} (${normalized})`);
      continue;
    }

    matched++;
    const politicianId = result.trim();

    // Find the matching position (by politician_id, active, prefer ones with start_date)
    const posResult = runSQL(
      `SELECT id FROM politician_positions
       WHERE politician_id = '${escapeSQL(politicianId)}'
         AND end_date IS NULL
       ORDER BY start_date DESC NULLS LAST
       LIMIT 1`
    );

    if (!posResult) {
      // No active position found — try any position
      const anyPos = runSQL(
        `SELECT id FROM politician_positions
         WHERE politician_id = '${escapeSQL(politicianId)}'
         ORDER BY start_date DESC NULLS LAST
         LIMIT 1`
      );
      if (!anyPos) {
        console.log(`  ⚠ Politician found but no positions: ${p.name}`);
        continue;
      }

      // Update the most recent position
      runSQL(
        `UPDATE politician_positions SET
           acord_govern_code = ${sqlStr(p.acordCode)},
           acord_govern_url = ${sqlStr(p.acordUrl)},
           appointment_source = COALESCE(appointment_source, 'acord_govern'),
           appointing_government_id = (
             SELECT id FROM governments
             WHERE '${p.sessionDate}'::date >= start_date
               AND (end_date IS NULL OR '${p.sessionDate}'::date < end_date)
             LIMIT 1
           )
         WHERE id = '${escapeSQL(anyPos.trim())}'`
      );
      updated++;
      console.log(`  ✓ Updated (recent pos): ${p.name} — ${p.acordCode || "no code"}`);
      continue;
    }

    // Update the active position
    const posId = posResult.trim();
    runSQL(
      `UPDATE politician_positions SET
         acord_govern_code = ${sqlStr(p.acordCode)},
         acord_govern_url = ${sqlStr(p.acordUrl)},
         appointment_source = COALESCE(appointment_source, 'acord_govern'),
         appointing_government_id = (
           SELECT id FROM governments
           WHERE '${p.sessionDate}'::date >= start_date
             AND (end_date IS NULL OR '${p.sessionDate}'::date < end_date)
           LIMIT 1
         )
       WHERE id = '${escapeSQL(posId)}'`
    );
    updated++;
    console.log(`  ✓ Updated: ${p.name} — ${p.acordCode || "no code"}`);
  }

  console.log(`\nResults:`);
  console.log(`  Matched: ${matched}`);
  console.log(`  Not found: ${notFound}`);
  console.log(`  Updated positions: ${updated}`);
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  console.log("=== Sync Acords del Govern (SODA ub8p-uqwj) ===\n");

  // 1. Fetch
  const records = await fetchAllRecords();

  // 2. Save raw
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(OUTPUT_FILE, JSON.stringify(records, null, 2));
  console.log(`Saved raw data to ${OUTPUT_FILE}`);

  if (FETCH_ONLY) {
    console.log("\n--fetch-only: skipping DB updates");
    return;
  }

  // 3. Parse titles for person names
  const parsed: ParsedAppointment[] = [];
  let unparseable = 0;

  for (const r of records) {
    const p = parseAppointment(r);
    if (p) {
      parsed.push(p);
    } else {
      unparseable++;
    }
  }

  console.log(`\nParsed ${parsed.length} appointments with person names (${unparseable} generic/unparseable)`);

  for (const p of parsed) {
    console.log(`  ${p.sessionDate} | ${p.name} | ${p.position} | ${p.acordCode || "-"}`);
  }

  // 4. Match and update DB
  matchAndUpdate(parsed);

  console.log("\n=== Done ===");
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
