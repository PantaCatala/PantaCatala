/**
 * Menjometre Contractes.cat Data Sync Script
 *
 * Fetches public procurement contracts from the Socrata SODA API
 * dataset ybgg-dgi6 ("Contractació pública a Catalunya") and loads
 * them into Supabase via direct SQL (psql) for performance.
 *
 * API: https://analisi.transparenciacatalunya.cat/resource/ybgg-dgi6.json
 * Data: ~1.65M contracts, 2015-2026
 *
 * Usage: npx tsx scripts/sync-contractes.ts [--full | --resume | --dry-run | --skip-aggregation]
 */

import { execSync } from "child_process";
import { writeFileSync, unlinkSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

// ============================================================
// SODA API types
// ============================================================

interface SodaContract {
  codi_expedient?: string;
  identificacio_adjudicatari?: string;
  denominacio_adjudicatari?: string;
  import_adjudicacio_sense?: string;
  import_adjudicacio_amb_iva?: string;
  data_adjudicacio_contracte?: string;
  data_formalitzacio_contracte?: string;
  data_publicacio_contracte?: string;
  nom_organ?: string;
  tipus_contracte?: string;
  procediment?: string;
  codi_cpv?: string;
  objecte_contracte?: string;
  ofertes_rebudes?: string;
  numero_lot?: string;
  enllac_publicacio?: { url?: string };
}

// ============================================================
// Constants
// ============================================================

const SODA_BASE = "https://analisi.transparenciacatalunya.cat/resource/ybgg-dgi6.json";
const BATCH_SIZE = 50000;
const SQL_BATCH = 5000; // rows per INSERT statement
const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 3000;
const RATE_LIMIT_MS = 200;
const DB_CONTAINER = "supabase_db_Menjometre";

// ============================================================
// Helpers
// ============================================================

async function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function slugify(name: string): string {
  return name
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    // Normalize corporate suffixes before slug generation
    .replace(/\bS\.\s*A\.\s*U\b\.?/g, "SAU")
    .replace(/\bS\.\s*A\b\.?/g, "SA")
    .replace(/\bS\.\s*L\.\s*U\b\.?/g, "SLU")
    .replace(/\bS\.\s*L\b\.?/g, "SL")
    .replace(/\bS\.\s*C\.\s*C\.\s*L\b\.?/g, "SCCL")
    .replace(/\bS\.\s*C\.\s*P\b\.?/g, "SCP")
    .replace(/\bS\.\s*C\b\.?/g, "SC")
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function parseCif(raw: string | undefined): string | null {
  if (!raw || !raw.trim()) return null;
  const trimmed = raw.trim().toUpperCase();
  // Reject masked/placeholder CIFs (GDPR practice by some organs)
  if (isMaskedCif(trimmed)) return null;
  if (/^[A-Z]\d{7}[A-Z0-9]$/.test(trimmed)) return trimmed;
  if (/^\d{8}[A-Z]$/.test(trimmed)) return trimmed;
  if (/^[A-Z]{2}\d{5,}$/.test(trimmed)) return trimmed;
  return null;
}

/** Detect GDPR-masked or placeholder CIFs from SODA contract data */
function isMaskedCif(cif: string): boolean {
  // Patterns seen in contractes.cat: *, **, ***, ----, /, etc.
  if (/^[*\-/.\s]+$/.test(cif)) return true;
  // "*** XXXX **" pattern (partially masked)
  if (cif.includes('*')) return true;
  // Common placeholders
  if (['DESCONEGUT', 'ESTRANGER', 'VARIOS', 'DIVERSE', 'NO CONSTA'].includes(cif)) return true;
  return false;
}

function parseAmount(val: string | undefined): number | null {
  if (!val) return null;
  const num = parseFloat(val);
  return isNaN(num) || num <= 0 ? null : num;
}

function parseYear(dateStr: string | undefined): number | null {
  if (!dateStr) return null;
  const year = parseInt(dateStr.substring(0, 4), 10);
  return isNaN(year) || year < 2000 || year > 2030 ? null : year;
}

function parseDate(dateStr: string | undefined): string | null {
  if (!dateStr) return null;
  const match = dateStr.match(/^\d{4}-\d{2}-\d{2}/);
  if (!match) return null;
  const year = parseInt(match[0].substring(0, 4), 10);
  if (year < 2000 || year > 2030) return null;
  return match[0];
}

/** Escape a string for SQL single-quoted literal */
function esc(val: string | null | undefined): string {
  if (val === null || val === undefined) return "NULL";
  return "'" + val.replace(/'/g, "''").replace(/\\/g, "\\\\") + "'";
}

function escNum(val: number | null): string {
  if (val === null || val === undefined) return "NULL";
  return String(val);
}

/** Run SQL via docker exec psql */
function runSQL(sql: string): string {
  try {
    const result = execSync(
      `docker exec -i ${DB_CONTAINER} psql -U postgres -t -A`,
      { input: sql, stdio: ["pipe", "pipe", "pipe"], maxBuffer: 50 * 1024 * 1024 }
    );
    return result.toString().trim();
  } catch (e: any) {
    const stderr = e.stderr?.toString().trim() || "";
    if (stderr && !stderr.includes("NOTICE")) {
      console.error(`  SQL error: ${stderr.substring(0, 200)}`);
    }
    return e.stdout?.toString().trim() || "";
  }
}

/** Run SQL from a temp file (for very large statements) */
function runSQLFile(sql: string): string {
  const tmpFile = join(tmpdir(), `menjometre_contracts_${Date.now()}.sql`);
  try {
    writeFileSync(tmpFile, sql);
    const result = execSync(
      `cat "${tmpFile}" | docker exec -i ${DB_CONTAINER} psql -U postgres -t -A`,
      { stdio: ["pipe", "pipe", "pipe"], maxBuffer: 50 * 1024 * 1024 }
    );
    return result.toString().trim();
  } catch (e: any) {
    const stderr = e.stderr?.toString().trim() || "";
    if (stderr && !stderr.includes("NOTICE") && !stderr.includes("duplicate key")) {
      console.error(`  SQL file error: ${stderr.substring(0, 300)}`);
    }
    return e.stdout?.toString().trim() || "";
  } finally {
    try { unlinkSync(tmpFile); } catch {}
  }
}

// ============================================================
// SODA API client
// ============================================================

async function fetchSodaPage(offset: number): Promise<SodaContract[]> {
  const params = new URLSearchParams({
    $limit: String(BATCH_SIZE),
    $offset: String(offset),
    $where: "(import_adjudicacio_sense is not null OR import_adjudicacio_amb_iva is not null)",
    $order: "codi_expedient ASC",
  });

  const url = `${SODA_BASE}?${params}`;

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      const response = await fetch(url, {
        headers: {
          Accept: "application/json",
          "User-Agent": "Menjometre/1.0 (open data observatory)",
        },
      });

      if (response.status === 429 || response.status >= 500) {
        const delay = RETRY_DELAY_MS * Math.pow(2, attempt - 1);
        console.warn(`  SODA API ${response.status}, retrying in ${delay}ms...`);
        await sleep(delay);
        continue;
      }

      if (!response.ok) {
        throw new Error(`SODA API error: ${response.status} ${response.statusText}`);
      }

      return (await response.json()) as SodaContract[];
    } catch (err) {
      if (attempt === MAX_RETRIES) throw err;
      const delay = RETRY_DELAY_MS * Math.pow(2, attempt - 1);
      console.warn(`  Fetch error: ${(err as Error).message}, retrying in ${delay}ms...`);
      await sleep(delay);
    }
  }

  throw new Error("Unreachable");
}

// ============================================================
// Bulk SQL insert logic
// ============================================================

function upsertEntitiesSQL(records: SodaContract[]): { count: number; cifToSlug: Map<string, string> } {
  const cifEntities = new Map<string, { slug: string; name: string; cif: string }>();
  const slugEntities = new Map<string, { slug: string; name: string }>();

  for (const record of records) {
    const name = record.denominacio_adjudicatari?.trim();
    if (!name) continue;

    const cif = parseCif(record.identificacio_adjudicatari);
    const slug = slugify(name);

    if (cif) {
      // CIF-first: CIF is the authoritative identity
      if (!cifEntities.has(cif)) {
        cifEntities.set(cif, { slug, name, cif });
      }
    } else {
      // No CIF (masked or absent): slug fallback, only if not claimed by CIF
      if (!slugEntities.has(slug)) {
        slugEntities.set(slug, { slug, name });
      }
    }
  }

  // Remove slug entities that share a slug with a CIF entity (CIF wins)
  for (const cifEntity of cifEntities.values()) {
    slugEntities.delete(cifEntity.slug);
  }

  // Build CIF→slug map for contract slug resolution
  // First check DB for existing entities with these CIFs (RAISC canonical slugs)
  const allCifs = Array.from(cifEntities.keys());
  const cifToSlug = new Map<string, string>();

  for (let i = 0; i < allCifs.length; i += 300) {
    const chunk = allCifs.slice(i, i + 300);
    const cifList = chunk.map(c => esc(c)).join(",");
    const result = runSQL(`SELECT cif, slug FROM entities WHERE cif IN (${cifList});`);
    for (const line of result.split("\n").filter(l => l.includes("|"))) {
      const [cif, slug] = line.split("|").map(s => s.trim());
      if (cif && slug) cifToSlug.set(cif, slug);
    }
  }

  // For CIFs not in DB yet, use the slug from this batch
  for (const [cif, entity] of cifEntities) {
    if (!cifToSlug.has(cif)) {
      cifToSlug.set(cif, entity.slug);
    }
  }

  let total = 0;

  // Pass 1: CIF entities FIRST (authoritative)
  const withCif = Array.from(cifEntities.values());
  for (let i = 0; i < withCif.length; i += SQL_BATCH) {
    const chunk = withCif.slice(i, i + SQL_BATCH);
    // Upsert by CIF — preserves existing slug (RAISC canonical)
    const stmts = chunk.map(e =>
      `INSERT INTO entities (slug, name, cif) VALUES (${esc(e.slug)}, ${esc(e.name)}, ${esc(e.cif)})
       ON CONFLICT (cif) WHERE cif IS NOT NULL DO UPDATE SET name = COALESCE(entities.name, EXCLUDED.name)`
    ).join(";\n");
    try {
      runSQLFile(stmts + ";");
    } catch {
      // Slug conflict — entity exists with this slug but different CIF
      // Fall back to individual updates by CIF (keep existing slug)
      for (const e of chunk) {
        try {
          runSQLFile(
            `UPDATE entities SET name = COALESCE(entities.name, ${esc(e.name)}) WHERE cif = ${esc(e.cif)};
             INSERT INTO entities (slug, name, cif) VALUES (${esc(e.slug)}, ${esc(e.name)}, ${esc(e.cif)})
             ON CONFLICT (slug) DO NOTHING
             ON CONFLICT (cif) WHERE cif IS NOT NULL DO NOTHING;`
          );
        } catch { /* entity exists under different slug+cif combo, skip */ }
      }
    }
    total += chunk.length;
  }

  // Pass 2: No-CIF entities — only create if slug doesn't exist
  const withoutCif = Array.from(slugEntities.values());
  for (let i = 0; i < withoutCif.length; i += SQL_BATCH) {
    const chunk = withoutCif.slice(i, i + SQL_BATCH);
    const values = chunk.map(e =>
      `(${esc(e.slug)}, ${esc(e.name)})`
    ).join(",\n");

    const sql = `
      INSERT INTO entities (slug, name)
      VALUES ${values}
      ON CONFLICT (slug) DO NOTHING;
    `;
    runSQLFile(sql);
    total += chunk.length;
  }

  return { count: total, cifToSlug };
}

interface ContractRow {
  entity_slug: string;
  cif: string | null;
  codi_expedient: string | null;
  lot_number: string;
  amount: number | null;
  amount_with_vat: number | null;
  contract_year: number | null;
  contract_date: string | null;
  organ: string | null;
  contract_type: string | null;
  procedure_type: string | null;
  cpv_code: string | null;
  description: string | null;
  num_bidders: number | null;
  publication_url: string | null;
}

function insertContractsSQL(records: SodaContract[], cifToSlug: Map<string, string>): { processed: number; skipped: number } {
  const contracts: ContractRow[] = [];

  for (const record of records) {
    const name = record.denominacio_adjudicatari?.trim();
    if (!name) continue;

    // Only use import_adjudicacio_sense (excl. VAT) for the amount column.
    // Never fall back to import_adjudicacio_amb_iva — mixing VAT-inclusive and
    // VAT-exclusive amounts in the same column corrupts aggregations and scoring.
    const amount = parseAmount(record.import_adjudicacio_sense);
    const amountWithVat = parseAmount(record.import_adjudicacio_amb_iva);
    if (!amount && !amountWithVat) continue;

    const cif = parseCif(record.identificacio_adjudicatari);
    const slug = slugify(name);

    // CIF-first: if entity exists with this CIF, use its canonical slug
    const canonicalSlug = (cif && cifToSlug.get(cif)) || slug;

    // Use fallback dates: adjudicació > formalització > publicació
    const contractDateStr = record.data_adjudicacio_contracte
      || record.data_formalitzacio_contracte
      || record.data_publicacio_contracte;

    contracts.push({
      entity_slug: canonicalSlug,
      cif,
      codi_expedient: record.codi_expedient || null,
      lot_number: record.numero_lot?.trim() || '',
      amount,
      amount_with_vat: amountWithVat,
      contract_year: parseYear(contractDateStr),
      contract_date: parseDate(contractDateStr),
      organ: record.nom_organ || null,
      contract_type: record.tipus_contracte || null,
      procedure_type: record.procediment || null,
      cpv_code: record.codi_cpv || null,
      description: record.objecte_contracte || null,
      num_bidders: record.ofertes_rebudes ? parseInt(record.ofertes_rebudes, 10) || null : null,
      publication_url: record.enllac_publicacio?.url || null,
    });
  }

  // Deduplicate: CIF-based for CIF contracts, slug-based for no-CIF
  const seen = new Set<string>();
  const unique = contracts.filter((c) => {
    if (!c.codi_expedient) return true;
    const key = c.cif
      ? `${c.codi_expedient}|${c.cif}|${c.lot_number}`
      : `${c.codi_expedient}|${c.entity_slug}|${c.lot_number}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  const skipped = contracts.length - unique.length;

  if (unique.length === 0) return { processed: 0, skipped };

  let processed = 0;

  // Split into CIF and no-CIF for two-tier dedup
  const cifContracts = unique.filter(c => c.cif);
  const noCifContracts = unique.filter(c => !c.cif);

  const COLUMNS = `(entity_slug, cif, codi_expedient, lot_number,
        amount, amount_with_vat,
        contract_year, contract_date,
        organ, contract_type, procedure_type,
        cpv_code, description, num_bidders, publication_url)`;

  function formatValues(chunk: ContractRow[]): string {
    return chunk.map(c =>
      `(${esc(c.entity_slug)}, ${esc(c.cif)}, ${esc(c.codi_expedient)}, ${esc(c.lot_number)}, ` +
      `${escNum(c.amount)}, ${escNum(c.amount_with_vat)}, ` +
      `${escNum(c.contract_year)}, ${c.contract_date ? esc(c.contract_date) : "NULL"}, ` +
      `${esc(c.organ)}, ${esc(c.contract_type)}, ${esc(c.procedure_type)}, ` +
      `${esc(c.cpv_code)}, ${esc(c.description)}, ${escNum(c.num_bidders)}, ${esc(c.publication_url)})`
    ).join(",\n");
  }

  // CIF contracts: dedup by (codi_expedient, cif, lot_number)
  for (let i = 0; i < cifContracts.length; i += SQL_BATCH) {
    const chunk = cifContracts.slice(i, i + SQL_BATCH);
    const sql = `
      INSERT INTO contracts ${COLUMNS}
      VALUES ${formatValues(chunk)}
      ON CONFLICT (codi_expedient, cif, lot_number)
      WHERE codi_expedient IS NOT NULL AND cif IS NOT NULL AND cif != ''
      DO UPDATE SET amount = EXCLUDED.amount, amount_with_vat = EXCLUDED.amount_with_vat,
        num_bidders = EXCLUDED.num_bidders;
    `;
    runSQLFile(sql);
    processed += chunk.length;
  }

  // No-CIF contracts: dedup by (codi_expedient, entity_slug, lot_number)
  for (let i = 0; i < noCifContracts.length; i += SQL_BATCH) {
    const chunk = noCifContracts.slice(i, i + SQL_BATCH);
    const sql = `
      INSERT INTO contracts ${COLUMNS}
      VALUES ${formatValues(chunk)}
      ON CONFLICT (codi_expedient, entity_slug, lot_number)
      WHERE codi_expedient IS NOT NULL AND (cif IS NULL OR cif = '')
      DO UPDATE SET amount = EXCLUDED.amount, amount_with_vat = EXCLUDED.amount_with_vat,
        num_bidders = EXCLUDED.num_bidders;
    `;
    runSQLFile(sql);
    processed += chunk.length;
  }

  return { processed, skipped };
}

// ============================================================
// Aggregation
// ============================================================

function aggregateContractStats() {
  console.log("\n=== Aggregating contract stats via SQL ===");

  // Remove empty-lot duplicates where lot-specific rows exist
  console.log("  Removing empty-lot duplicates (CIF-based)...");
  runSQL(`
    DELETE FROM contracts
    WHERE lot_number = '' AND codi_expedient IS NOT NULL AND cif IS NOT NULL AND cif != ''
    AND (codi_expedient, cif) IN (
      SELECT codi_expedient, cif FROM contracts
      WHERE codi_expedient IS NOT NULL AND lot_number != '' AND cif IS NOT NULL AND cif != ''
      GROUP BY codi_expedient, cif
    );
  `);
  console.log("  Removing empty-lot duplicates (slug fallback)...");
  runSQL(`
    DELETE FROM contracts
    WHERE lot_number = '' AND codi_expedient IS NOT NULL AND (cif IS NULL OR cif = '')
    AND (codi_expedient, entity_slug) IN (
      SELECT codi_expedient, entity_slug FROM contracts
      WHERE codi_expedient IS NOT NULL AND lot_number != '' AND (cif IS NULL OR cif = '')
      GROUP BY codi_expedient, entity_slug
    );
  `);

  // Backfill entity_id (CIF-first, then slug fallback)
  console.log("  Backfilling entity_id (CIF-based)...");
  runSQL(`
    UPDATE contracts c SET entity_id = e.id
    FROM entities e WHERE c.cif = e.cif AND c.entity_id IS NULL AND c.cif IS NOT NULL AND c.cif != '';
  `);
  // Slug fallback only for contracts with no CIF — prevents cross-CIF misattribution
  console.log("  Backfilling entity_id (slug fallback, no-CIF only)...");
  runSQL(`
    UPDATE contracts c SET entity_id = e.id
    FROM entities e WHERE c.entity_slug = e.slug AND c.entity_id IS NULL
      AND (c.cif IS NULL OR c.cif = '');
  `);

  // Aggregate contract totals per entity (CIF-first, then slug fallback)
  console.log("  Updating entity contract totals (CIF-based)...");
  runSQL(`
    WITH contract_agg AS (
      SELECT cif,
        SUM(amount) AS total_contract_amount,
        COUNT(*) AS total_contracts
      FROM contracts
      WHERE superseded IS NOT TRUE AND cif IS NOT NULL AND cif != ''
      GROUP BY cif
    )
    UPDATE entities e SET
      total_contracts = ca.total_contracts,
      total_contract_amount = ca.total_contract_amount,
      total_public_funds = COALESCE(e.total_amount, 0) + ca.total_contract_amount,
      updated_at = NOW()
    FROM contract_agg ca WHERE e.cif = ca.cif;
  `);
  console.log("  Updating entity contract totals (slug fallback)...");
  runSQL(`
    WITH contract_agg_nocif AS (
      SELECT entity_slug,
        SUM(amount) AS total_contract_amount,
        COUNT(*) AS total_contracts
      FROM contracts
      WHERE superseded IS NOT TRUE AND (cif IS NULL OR cif = '')
      GROUP BY entity_slug
    )
    UPDATE entities e SET
      total_contracts = COALESCE(e.total_contracts, 0) + ca.total_contracts,
      total_contract_amount = COALESCE(e.total_contract_amount, 0) + ca.total_contract_amount,
      total_public_funds = COALESCE(e.total_amount, 0) + COALESCE(e.total_contract_amount, 0) + ca.total_contract_amount,
      updated_at = NOW()
    FROM contract_agg_nocif ca WHERE e.slug = ca.entity_slug AND (e.cif IS NULL OR e.cif = '');
  `);

  // Set total_public_funds for entities without contracts
  console.log("  Setting total_public_funds for entities without contracts...");
  runSQL(`
    UPDATE entities SET total_public_funds = COALESCE(total_amount, 0)
    WHERE total_contracts = 0 OR total_contracts IS NULL;
  `);

  // Update yearly stats (CIF-first join with slug fallback)
  console.log("  Updating yearly contract stats...");
  runSQL(`
    WITH yearly_contracts AS (
      SELECT e.id AS entity_id, c.contract_year AS year,
        SUM(c.amount) AS amount, COUNT(*) AS cnt
      FROM contracts c
      JOIN entities e ON (c.cif IS NOT NULL AND c.cif != '' AND e.cif = c.cif)
                      OR ((c.cif IS NULL OR c.cif = '') AND e.slug = c.entity_slug AND (e.cif IS NULL OR e.cif = ''))
      WHERE c.superseded IS NOT TRUE AND c.contract_year IS NOT NULL
      GROUP BY e.id, c.contract_year
    )
    UPDATE entity_yearly_stats eys SET
      contract_count = yc.cnt,
      contract_amount = yc.amount
    FROM yearly_contracts yc
    WHERE eys.entity_id = yc.entity_id AND eys.year = yc.year;
  `);

  // Refresh matviews
  console.log("  Refreshing materialized views...");
  const matviews = ["homepage_stats_mv", "ranking_filter_options_mv", "contract_yearly_stats_mv"];
  for (const mv of matviews) {
    try {
      runSQL(`REFRESH MATERIALIZED VIEW CONCURRENTLY ${mv};`);
      console.log(`    ${mv} refreshed`);
    } catch {}
  }

  console.log("  Aggregation complete");
}

// ============================================================
// Main
// ============================================================

async function main() {
  const args = process.argv.slice(2);
  const isDryRun = args.includes("--dry-run");
  const isFull = args.includes("--full");
  const skipAggregation = args.includes("--skip-aggregation");

  console.log("=== Menjometre Contractes.cat Data Sync (SQL mode) ===");
  console.log(`Source: SODA API (dataset ybgg-dgi6)`);
  console.log(`Mode: ${isDryRun ? "dry-run" : isFull ? "full" : "resume"}`);
  console.log(`Batch size: ${BATCH_SIZE} (API) / ${SQL_BATCH} (SQL insert)`);

  // Fetch first batch
  console.log("\nFetching first batch...");
  const firstBatch = await fetchSodaPage(0);
  console.log(`First batch: ${firstBatch.length} records`);

  if (isDryRun) {
    console.log("\n=== DRY RUN: Sample records ===");
    for (const record of firstBatch.slice(0, 5)) {
      const cif = parseCif(record.identificacio_adjudicatari);
      console.log(`  ${record.data_adjudicacio_contracte?.substring(0, 10)} | ${cif || "NO-CIF"} | ${record.denominacio_adjudicatari?.substring(0, 40)} | EUR${record.import_adjudicacio_sense} | ${record.nom_organ?.substring(0, 30)}`);
    }

    const countUrl = `${SODA_BASE}?$select=count(*) as cnt&$where=(import_adjudicacio_sense is not null OR import_adjudicacio_amb_iva is not null)`;
    const countResp = await fetch(countUrl);
    const countData = await countResp.json();
    console.log(`\nTotal matching records: ${Number(countData[0]?.cnt ?? 0).toLocaleString()}`);
    console.log("Dry run complete. No data written.");
    return;
  }

  // Determine resume offset
  let startOffset = 0;
  if (!isFull) {
    const existing = runSQL("SELECT COUNT(*) FROM contracts;");
    const existingCount = parseInt(existing) || 0;
    if (existingCount > 0) {
      // Round down to nearest BATCH_SIZE
      startOffset = Math.floor(existingCount / BATCH_SIZE) * BATCH_SIZE;
      console.log(`Resuming from offset ${startOffset} (${existingCount} existing contracts)`);
    }
  }

  const startTime = Date.now();

  try {
    let totalFetched = 0;
    let totalProcessed = 0;
    let totalSkipped = 0;
    let offset = startOffset;

    while (true) {
      const elapsed = ((Date.now() - startTime) / 1000).toFixed(0);
      console.log(`\nOffset ${offset.toLocaleString()} [${elapsed}s]...`);

      const batch = offset === 0 && startOffset === 0 ? firstBatch : await fetchSodaPage(offset);

      if (batch.length === 0) {
        console.log("Empty batch, stopping.");
        break;
      }

      totalFetched += batch.length;
      console.log(`  Fetched ${batch.length} records (total: ${totalFetched.toLocaleString()})`);

      // Upsert entities via SQL (CIF-first)
      const { count: entityCount, cifToSlug } = upsertEntitiesSQL(batch);
      console.log(`  Upserted ${entityCount} entities (${cifToSlug.size} CIF-mapped)`);

      // Insert contracts via SQL (using canonical slugs from CIF lookup)
      const { processed, skipped } = insertContractsSQL(batch, cifToSlug);
      totalProcessed += processed;
      totalSkipped += skipped;
      console.log(`  Inserted ${processed} contracts (dedup skipped: ${skipped})`);

      offset += batch.length;

      // Rate limit
      await sleep(RATE_LIMIT_MS);

      if (batch.length < BATCH_SIZE) break;
    }

    // Aggregate
    if (!skipAggregation) {
      aggregateContractStats();
    } else {
      console.log("\n=== Skipping aggregation (--skip-aggregation) ===");
    }

    const totalElapsed = ((Date.now() - startTime) / 1000).toFixed(1);
    console.log("\n=== Sync Summary ===");
    console.log(`Records fetched: ${totalFetched.toLocaleString()}`);
    console.log(`Records processed: ${totalProcessed.toLocaleString()}`);
    console.log(`Records skipped (dedup): ${totalSkipped.toLocaleString()}`);
    console.log(`Time: ${totalElapsed}s`);
    console.log("Status: COMPLETED");

    // Verify
    const finalCount = runSQL("SELECT COUNT(*) FROM contracts;");
    console.log(`Contracts in DB: ${parseInt(finalCount).toLocaleString()}`);
  } catch (err) {
    console.error("\n=== Sync FAILED ===", err);
    process.exit(1);
  }
}

main();
