/**
 * sync-soda-lobby.ts
 *
 * Fetches dataset gwpn-de62 (Registre de grups d'interès de Catalunya)
 * from analisi.transparenciacatalunya.cat — ~6,983 registered lobby groups.
 *
 * Enriches entities with:
 *   - is_lobby = TRUE
 *   - lobby_rgi_code = num_inscripcio (RGI registration number, used for meetings join)
 *   - lobby_category = categoria_registre (e.g. "Categoria II. Sector empresarial i de base associativa")
 *   - lobby_declared_funds = fons_p_blics (declared public funds in EUR)
 *   - lobby_declared_year = year extracted from exer_financier_tancat_fi
 *   - lobby_source = 'soda_lobby_cat'
 *   - lobby_data = JSONB with fields not stored in columns (subcategory, interest areas)
 *
 * Matching: name-only (no NIF/CIF in this dataset). Slug match from nom field,
 * with fallback to rao_social (official registry name, often cleaner).
 * Excludes entities with CIF prefix Q or P (public bodies, ~36 false positives).
 *
 * NOTE: lobby_declared_funds is declared activity funds, NOT the same as grants received.
 * The ratio lobby_declared_funds / total_public_funds is computed at display time.
 *
 * Usage:
 *   npx tsx scripts/sync-soda-lobby.ts              # fetch + update DB
 *   npx tsx scripts/sync-soda-lobby.ts --dry-run    # preview SQL, no writes
 *   npx tsx scripts/sync-soda-lobby.ts --fetch-only # save raw JSON, skip DB
 */

import * as fs from "fs";
import * as path from "path";
import {
  fetchAllSodaRecords,
  rows,
  executeBatch,
  parseEuropeanNumber,
  sqlStr,
  sqlNum,
} from "./lib/soda-client";
import { slugify } from "./lib/slugify";

// ─── Config ──────────────────────────────────────────────────────────────────

const DATASET_ID = "gwpn-de62";
const DATA_DIR = path.join(process.cwd(), "internal");
const RAW_FILE = path.join(DATA_DIR, "lobby_raw.json");

const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const FETCH_ONLY = args.includes("--fetch-only");

// CIF prefixes that identify public bodies — not lobby organisations
// ~36 false positives confirmed in 2026-03-27 analysis
const PUBLIC_BODY_CIF_PREFIXES = /^[QqPp]/;

// ─── Types ───────────────────────────────────────────────────────────────────

interface LobbyRecord {
  nom?: string;
  rao_social?: string;           // official registry name (fallback for slug match)
  num_inscripcio?: string;       // RGI registration number (used to join with hd8k-y28e meetings)
  tipus_grup?: string;
  categoria_registre?: string;
  subcategoria_registre?: string;
  fons_p_blics?: string;         // declared public funds (decimal string, may be "0")
  volum_anual_negocis?: string;
  ambits_interes?: string;       // pipe-separated interest areas
  exer_financier_tancat_fi?: string;  // financial year end date (ISO datetime)
  data_alta?: string;
  [key: string]: string | undefined;
}

// ─── Main ────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  console.log("=== Lobby Register Sync ===");
  console.log(`Dataset: ${DATASET_ID} | Dry-run: ${DRY_RUN}`);

  // ── 0. Reset existing lobby flags (idempotency) ───────────────────────────
  // Reset before re-tagging so entities removed from the registry don't stay tagged
  if (!DRY_RUN && !FETCH_ONLY) {
    console.log("\n[0/4] Resetting existing is_lobby flags…");
    executeBatch(
      [`UPDATE entities SET is_lobby = FALSE, lobby_rgi_code = NULL WHERE is_lobby = TRUE;`],
      false
    );
    console.log("  Reset done.");
  }

  // ── 1. Fetch all lobby records ────────────────────────────────────────────
  console.log("\n[1/4] Fetching lobby register…");

  const allRecords = await fetchAllSodaRecords<LobbyRecord>(DATASET_ID);
  console.log(`  Total records: ${allRecords.length}`);

  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(RAW_FILE, JSON.stringify(allRecords, null, 2));
  console.log(`  Saved raw data → ${RAW_FILE}`);

  if (FETCH_ONLY) {
    console.log("--fetch-only: skipping DB operations.");
    return;
  }

  // ── 2. Match against entities ─────────────────────────────────────────────
  console.log("\n[2/4] Matching against entities…");

  const entityRows = rows(
    `SELECT id, slug, name, cif FROM entities WHERE is_anonymized = FALSE`
  );

  const entityBySlug = new Map<string, { id: string; name: string; cif: string | null }>();
  for (const [id, slug, name, cif] of entityRows) {
    entityBySlug.set(slug, { id, name, cif: cif ?? null });
  }
  console.log(`  Entities loaded: ${entityRows.length}`);

  let matched = 0;
  let unmatched = 0;
  let skippedPublicBody = 0;

  interface MatchedLobby {
    record: LobbyRecord;
    entityId: string;
    declaredFunds: number | null;
    declaredYear: number | null;
  }

  const matches: MatchedLobby[] = [];

  for (const record of allRecords) {
    // Try primary name first, then fallback to rao_social (official registry name)
    const primaryName = record.nom?.trim();
    const fallbackName = record.rao_social?.trim();

    let entity: { id: string; name: string; cif: string | null } | undefined;

    if (primaryName) {
      entity = entityBySlug.get(slugify(primaryName));
    }
    if (!entity && fallbackName && fallbackName !== primaryName) {
      entity = entityBySlug.get(slugify(fallbackName));
    }

    if (!entity) {
      unmatched++;
      continue;
    }

    // Skip public bodies (CIF prefix Q or P) — they register as lobbies
    // but are not private interest groups in the relevant sense
    if (entity.cif && PUBLIC_BODY_CIF_PREFIXES.test(entity.cif)) {
      skippedPublicBody++;
      unmatched++;
      continue;
    }

    // Parse declared funds (fons_p_blics) — may be "0" or empty
    const rawFunds = record.fons_p_blics;
    const declaredFunds =
      rawFunds && rawFunds !== "0"
        ? parseEuropeanNumber(rawFunds)
        : null;

    // Extract declared year from financial year end date
    const fiDate = record.exer_financier_tancat_fi;
    const declaredYear = fiDate
      ? parseInt(fiDate.substring(0, 4), 10) || null
      : null;

    matches.push({
      record,
      entityId: entity.id,
      declaredFunds,
      declaredYear,
    });
    matched++;
  }

  console.log(`  Matched: ${matched} | Unmatched: ${unmatched} (${skippedPublicBody} public bodies skipped)`);

  // ── 3. Update entities ────────────────────────────────────────────────────
  console.log("\n[3/4] Updating entities…");

  const statements: string[] = [];

  for (const { record, entityId, declaredFunds, declaredYear } of matches) {
    // Store interest areas and subcategory in JSONB for future use without schema churn
    const lobbyData = {
      subcategoria: record.subcategoria_registre || null,
      ambits_interes: record.ambits_interes?.split("|").map((s) => s.trim()).filter(Boolean) || [],
      tipus_grup: record.tipus_grup || null,
    };

    // num_inscripcio is the RGI code used to join with the meetings dataset (hd8k-y28e)
    const rgiCode = record.num_inscripcio?.trim() || null;

    const stmt = `UPDATE entities SET
  is_lobby = TRUE,
  lobby_rgi_code = ${sqlStr(rgiCode)},
  lobby_category = ${sqlStr(record.categoria_registre)},
  lobby_declared_funds = ${sqlNum(declaredFunds)},
  lobby_declared_year = ${declaredYear !== null ? String(declaredYear) : "NULL"},
  lobby_source = 'soda_lobby_cat',
  lobby_data = ${sqlStr(JSON.stringify(lobbyData))}::jsonb
WHERE id = '${entityId}';`;

    statements.push(stmt);
  }

  executeBatch(statements, DRY_RUN);
  console.log(`  Updated ${statements.length} entities.`);

  // ── Summary ───────────────────────────────────────────────────────────────
  const withFunds = matches.filter((m) => m.declaredFunds !== null && m.declaredFunds > 0);
  const withRgiCode = matches.filter((m) => m.record.num_inscripcio?.trim());
  console.log("\n=== Summary ===");
  console.log(`  Records fetched:       ${allRecords.length}`);
  console.log(`  Matched:               ${matched}`);
  console.log(`  Unmatched:             ${unmatched}`);
  console.log(`  Skipped (public body): ${skippedPublicBody}`);
  console.log(`  With declared funds:   ${withFunds.length}`);
  console.log(`  With RGI code:         ${withRgiCode.length}`);
  console.log(DRY_RUN ? "\nDRY RUN complete — no DB changes." : "\nSync complete.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
