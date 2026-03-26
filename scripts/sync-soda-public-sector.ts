/**
 * sync-soda-public-sector.ts
 *
 * Fetches dataset kxrz-cgci (Registre d'entitats del sector públic de Catalunya)
 * from analisi.transparenciacatalunya.cat — 474 official public sector entities.
 *
 * Enriches entities with:
 *   - is_public_sector = TRUE (authoritative flag, distinct from is_public_admin heuristic)
 *   - public_sector_type = naturalesa_juridica_detall (e.g. "Societat mercantil", "Fundació")
 *   - cif (if entity has no CIF and NIF is available from dataset)
 *
 * Matching strategy: CIF/NIF exact match first, then slug fallback.
 *
 * Usage:
 *   npx tsx scripts/sync-soda-public-sector.ts              # fetch + update DB
 *   npx tsx scripts/sync-soda-public-sector.ts --dry-run    # preview SQL, no writes
 *   npx tsx scripts/sync-soda-public-sector.ts --fetch-only # save raw JSON, skip DB
 */

import * as fs from "fs";
import * as path from "path";
import {
  fetchAllSodaRecords,
  rows,
  runSQL,
  executeBatch,
  sqlStr,
  shellQuote,
  DB_CONTAINER,
  PSQL,
} from "./lib/soda-client";
import { slugify } from "./lib/slugify";

// ─── Config ──────────────────────────────────────────────────────────────────

const DATASET_ID = "kxrz-cgci";
const DATA_DIR = path.join(process.cwd(), "internal");
const RAW_FILE = path.join(DATA_DIR, "public_sector_raw.json");

const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const FETCH_ONLY = args.includes("--fetch-only");

// ─── Types ───────────────────────────────────────────────────────────────────

interface PublicSectorRecord {
  codi_registre?: string;
  denominaci?: string;           // entity name
  nif?: string;                  // CIF/NIF
  marca_o_acr_nim?: string;      // acronym
  naturalesa_jur_dica_detall?: string;  // legal form
  estat_registral?: string;      // "Alta" | "Baixa"
  departament_d_adscripci?: string;
  administraci_de_la_que_dep?: string;
  grau_de_participaci?: string;
  via_de_participaci?: string;
  [key: string]: string | undefined;
}

// ─── Main ────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  console.log("=== Public Sector Tagging Sync ===");
  console.log(`Dataset: ${DATASET_ID} | Dry-run: ${DRY_RUN}`);

  // ── 1. Fetch ──────────────────────────────────────────────────────────────
  console.log("\n[1/3] Fetching public sector entities…");

  // Only active registrations
  const allRecords = await fetchAllSodaRecords<PublicSectorRecord>(DATASET_ID, {
    $where: "estat_registral='Alta'",
  });

  console.log(`  Total active records: ${allRecords.length}`);

  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(RAW_FILE, JSON.stringify(allRecords, null, 2));
  console.log(`  Saved raw data → ${RAW_FILE}`);

  if (FETCH_ONLY) {
    console.log("--fetch-only: skipping DB operations.");
    return;
  }

  // ── 2. Build lookup maps from DB ──────────────────────────────────────────
  console.log("\n[2/3] Matching against entities…");

  // Load entity id, cif, slug for lookup
  const entityRows = rows(
    `SELECT id, cif, slug, name FROM entities WHERE is_anonymized = FALSE`
  );

  const entityByCif = new Map<string, { id: string; slug: string; name: string; hasCif: boolean }>();
  const entityBySlug = new Map<string, { id: string; cif: string | null; name: string }>();

  for (const [id, cif, slug, name] of entityRows) {
    if (cif) {
      entityByCif.set(cif.toUpperCase(), { id, slug, name, hasCif: true });
    }
    entityBySlug.set(slug, { id, cif: cif || null, name });
  }
  console.log(`  Entities loaded: ${entityRows.length} (${entityByCif.size} with CIF)`);

  interface MatchResult {
    record: PublicSectorRecord;
    entityId: string | null;
    entitySlug: string | null;
    matchedBy: "cif" | "slug" | null;
  }

  const updates: MatchResult[] = [];
  let matchedByCif = 0;
  let matchedBySlug = 0;
  let unmatched = 0;

  for (const record of allRecords) {
    const nif = record.nif?.toUpperCase().trim();
    const name = record.denominaci?.trim();

    // Try CIF match first
    if (nif && entityByCif.has(nif)) {
      const entity = entityByCif.get(nif)!;
      updates.push({ record, entityId: entity.id, entitySlug: entity.slug, matchedBy: "cif" });
      matchedByCif++;
      continue;
    }

    // Fallback: slug match
    if (name) {
      const slug = slugify(name);
      if (entityBySlug.has(slug)) {
        const entity = entityBySlug.get(slug)!;
        updates.push({ record, entityId: entity.id, entitySlug: slug, matchedBy: "slug" });
        matchedBySlug++;
        continue;
      }
    }

    unmatched++;
  }

  console.log(
    `  Matched: ${matchedByCif} by CIF, ${matchedBySlug} by slug | Unmatched: ${unmatched}`
  );

  // ── 3. Update entities ────────────────────────────────────────────────────
  console.log("\n[3/3] Updating entities…");

  const statements: string[] = [];

  for (const { record, entityId, matchedBy } of updates) {
    if (!entityId) continue;

    const legalType = record.naturalesa_jur_dica_detall?.trim() || null;

    // Enrich CIF if entity has none and dataset has NIF
    const nif = record.nif?.toUpperCase().trim();
    const cifUpdate =
      nif && matchedBy === "slug"
        ? `, cif = COALESCE(cif, ${sqlStr(nif)})`
        : "";

    const stmt = `UPDATE entities SET is_public_sector = TRUE, public_sector_type = ${sqlStr(legalType)}${cifUpdate} WHERE id = '${entityId}';`;
    statements.push(stmt);
  }

  executeBatch(statements, DRY_RUN);
  console.log(`  Updated ${statements.length} entities.`);

  // ── Summary ───────────────────────────────────────────────────────────────
  console.log("\n=== Summary ===");
  console.log(`  Records fetched:    ${allRecords.length}`);
  console.log(`  Matched by CIF:     ${matchedByCif}`);
  console.log(`  Matched by slug:    ${matchedBySlug}`);
  console.log(`  Unmatched:          ${unmatched}`);
  console.log(DRY_RUN ? "\nDRY RUN complete — no DB changes." : "\nSync complete.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
