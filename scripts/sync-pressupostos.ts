/**
 * Menjometre Budget Transfers Sync Script
 *
 * Fetches budget execution data from SODA API dataset ajns-4mi7
 * ("Execució mensual del pressupost de la Generalitat - Despeses")
 * and loads transfer chapters into Supabase via direct SQL (psql).
 *
 * API: https://analisi.transparenciacatalunya.cat/resource/ajns-4mi7.json
 * Data: ~1.6M records total, filtered to transfer chapters + December = ~5-10K rows
 *
 * Usage: npx tsx scripts/sync-pressupostos.ts [--full | --dry-run | --skip-aggregation]
 */

import { execSync } from "child_process";
import { writeFileSync, unlinkSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

// ============================================================
// SODA API types
// ============================================================

interface SodaBudgetRecord {
  exercici?: string;
  mes?: string;
  aplicaci?: string;
  posici_pressupost_ria?: string;
  cap_tol?: string;
  cap_tol_codi?: string;
  secci?: string;
  secci_codi?: string;
  cr_dits_inicials?: string;
  pressupost_definitiu?: string;
  obligacions_reconegudes?: string;
  entitat?: string;
  entitat_codi?: string;
}

// ============================================================
// Constants
// ============================================================

const SODA_BASE = "https://analisi.transparenciacatalunya.cat/resource/ajns-4mi7.json";
const BATCH_SIZE = 50000;
const SQL_BATCH = 2000;
const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 3000;
const RATE_LIMIT_MS = 200;
const DB_CONTAINER = "supabase_db_Menjometre";

// Transfer chapters to import
const TRANSFER_CHAPTERS = [
  "Transferències corrents",
  "Transferències de capital",
];

// Generic budget lines to SKIP (multi-recipient, cannot attribute to single entity)
const SKIP_PATTERNS = [
  "participació dels ajuntaments",
  "participació de les diputacions",
  "a empreses privades",
  "a famílies",
  "a corporacions locals",
  "concerts educatius",
  "farmàcia",
  "receptes mèdiques",
  "renda garantida",
  "a universitats públiques",
  "nòmina delegada",
  "prestació econòmica per cuidador",
  "prestació econòmica vinculada",
  "als centres especials de treball",
  "a altres institucions sense fi de lucre",
  "a fundacions",
  "beques",
  "a altres ens dependents",
  "a consorcis dependents",
  "a fundacions del sector públic",
  "a ens locals",
  "fons de cooperació local",
  "a empreses públiques",
  "interessos",
  "fons de contingència",
];

// ============================================================
// Top entity mapping: budget_name → entity_slug
// Covers >90% of money volume. Based on 2024 December data.
// ============================================================

const ENTITY_MAPPING = new Map<string, string>([
  // Health
  ["Al Servei Català de la Salut", "SERVEI-CATALA-DE-LA-SALUT"],
  ["A l'Institut Català de la Salut (ICS)", "INSTITUT-CATALA-DE-LA-SALUT"],
  ["A l'Institut Català de la Salut", "INSTITUT-CATALA-DE-LA-SALUT"],
  ["Al Consorci Mar Parc de Salut de Barcelona", "CONSORCI-MAR-PARC-DE-SALUT-DE-BARCELONA"],
  ["A Coordinació Logística Sanitària, AIE", "COORDINACIO-LOGISTICA-SANITARIA-AIE"],

  // Transport
  ["A l'Autoritat del Transport Metropolità, consorci per a la coordinació del sistema metropolità de transport públic de l'àrea de Barcelona", "AUTORITAT-DEL-TRANSPORT-METROPOLITA"],
  ["A Ferrocarrils de la Generalitat de Catalunya", "FERROCARRILS-DE-LA-GENERALITAT-DE-CATALUNYA"],
  ["A Infraestructures Ferroviàries de Catalunya (IFERCAT)", "INFRAESTRUCTURES-FERROVIARIES-DE-CATALUNYA"],

  // Media
  ["A la Corporació Catalana de Mitjans Audiovisuals (CCMA)", "CORP-CAT-DE-MITJANS-AUDIOVISUALS-SA"],

  // Employment
  ["Al Servei Públic d'Ocupació de Catalunya (SOC)", "SERVEI-PUBLIC-D-OCUPACIO-DE-CATALUNYA"],

  // Education - Universities
  ["A la Universitat de Barcelona", "UNIVERSITAT-DE-BARCELONA"],
  ["A la Universitat Autònoma de Barcelona", "UNIVERSITAT-AUTONOMA-DE-BARCELONA"],
  ["A la Universitat Politècnica de Catalunya", "UNIVERSITAT-POLITECNICA-DE-CATALUNYA"],
  ["A la Universitat Rovira i Virgili", "UNIVERSITAT-ROVIRA-I-VIRGILI"],
  ["A la Universitat Pompeu Fabra", "UNIVERSITAT-POMPEU-FABRA"],
  ["A la Universitat de Girona", "UNIVERSITAT-DE-GIRONA"],
  ["A la Universitat de Lleida", "UNIVERSITAT-DE-LLEIDA"],
  ["A la Fundació per a la Universitat Oberta de Catalunya", "FUNDACIO-PER-A-LA-UNIVERSITAT-OBERTA-DE-CATALUNYA"],

  // Research & Innovation
  ["A l'Agència de Gestió d'Ajuts Universitaris i de Recerca (AGAUR)", "AGENCIA-DE-GESTIO-D-AJUTS-UNIVERSITARIS-I-DE-RECERCA"],
  ["A la Fundació Institució Catalana de Recerca i Estudis Avançats (ICREA)", "FUNDACIO-INSTITUCIO-CATALANA-DE-RECERCA-I-ESTUDIS-AVANCATS"],
  ["A l'Institut de Recerca i Tecnologia Agroalimentàries (IRTA)", "INSTITUT-DE-RECERCA-I-TECNOLOGIA-AGROALIMENTARIES"],
  ["A la Fundació Centre de Regulació Genòmica (CRG)", "FUNDACIO-CENTRE-DE-REGULACIO-GENOMICA"],
  ["A la Fundació Institut de Recerca Biomèdica (IRB Barcelona)", "FUNDACIO-INSTITUT-DE-RECERCA-BIOMEDICA"],

  // Housing & Territory
  ["A l'Agència de l'Habitatge de Catalunya", "AGENCIA-DE-L-HABITATGE-DE-CATALUNYA"],
  ["A l'Institut Català del Sòl (INCASÒL)", "INSTITUT-CATALA-DEL-SOL"],
  ["A l'Institut Cartogràfic i Geològic de Catalunya", "INSTITUT-CARTOGRAFIC-I-GEOLOGIC-DE-CATALUNYA"],

  // Economy & Business
  ["A l'Agència per a la Competitivitat de l'Empresa", "AGENCIA-PER-A-LA-COMPETITIVITAT-DE-L-EMPRESA"],
  ["A l'Institut Català de Finances (ICF)", "INSTITUT-CATALA-DE-FINANCES"],
  ["A l'Agència Catalana de Turisme", "AGENCIA-CATALANA-DE-TURISME"],
  ["A Circuits de Catalunya, SL", "CIRCUITS-DE-CATALUNYA-SL"],

  // Culture
  ["A l'Institut Català de les Empreses Culturals (ICEC)", "INSTITUT-CATALA-DE-LES-EMPRESES-CULTURALS"],
  ["A l'Oficina de Suport a la Iniciativa Cultural", "OFICINA-DE-SUPORT-A-LA-INICIATIVA-CULTURAL"],
  ["A l'Oficina de Suport a a la Iniciativa Cultural", "OFICINA-DE-SUPORT-A-LA-INICIATIVA-CULTURAL"],
  ["A l'Agència Catalana del Patrimoni Cultural", "AGENCIA-CATALANA-DEL-PATRIMONI-CULTURAL"],

  // Environment & Energy
  ["A l'Agència de Residus de Catalunya (ARC)", "AGENCIA-DE-RESIDUS-DE-CATALUNYA"],
  ["A l'Institut Català d'Energia (ICAEN)", "INSTITUT-CATALA-D-ENERGIA"],
  ["A l'Agència Catalana de l'Aigua", "AGENCIA-CATALANA-DE-L-AIGUA"],

  // Social Services
  ["Al Consorci d'Educació de Barcelona", "CONSORCI-D-EDUCACIO-DE-BARCELONA"],
  ["Al Consorci de Serveis Socials de Barcelona", "CONSORCI-DE-SERVEIS-SOCIALS-DE-BARCELONA"],
  ["Al Consorci per a la Formació Contínua de Catalunya", "CONSORCI-PER-A-LA-FORMACIO-CONTINUA-DE-CATALUNYA"],
  ["Al Consorci per a la Normalització Lingüística", "CONSORCI-PER-A-LA-NORMALITZACIO-LINGUISTICA"],

  // Justice & Public Admin
  ["A l'Agència Tributària de Catalunya", "AGENCIA-TRIBUTARIA-DE-CATALUNYA"],
  ["Al Centre d'Iniciatives per a la Reinserció (CIRE)", "CENTRE-D-INICIATIVES-PER-A-LA-REINSERCIO"],
  ["A l'Escola d'Administració Pública de Catalunya", "ESCOLA-D-ADMINISTRACIO-PUBLICA-DE-CATALUNYA"],
  ["A l'Agència de Ciberseguretat de Catalunya", "AGENCIA-DE-CIBERSEGURETAT-DE-CATALUNYA"],
  ["Al Centre d'Atenció i Gestió de Trucades d'Urgència 112 Catalunya", "CENTRE-D-ATENCIO-I-GESTIO-DE-TRUCADES-D-URGENCIA-112-CATALUNYA"],

  // Cooperation & International
  ["A l'Agència Catalana de Cooperació al Desenvolupament", "AGENCIA-CATALANA-DE-COOPERACIO-AL-DESENVOLUPAMENT"],
  ["Transferències al Conselh Generau dera Val d'Aran", "CONSELH-GENERAU-D-ARAN"],

  // Sport & Women
  ["Al Consell Català de l'Esport", "CONSELL-CATALA-DE-L-ESPORT"],
  ["A l'Institut Català de les Dones (ICD)", "INSTITUT-CATALA-DE-LES-DONES"],
  ["A l'Institut Català de l'Acolliment i l'Adopció", "INSTITUT-CATALA-DE-L-ACOLLIMENT-I-L-ADOPCIO"],

  // Infrastructures
  ["A Infraestructures de la Generalitat de Catalunya, SAU", "INFRAESTRUCTURES-DE-LA-GENERALITAT-DE-CATALUNYA-SAU"],
  ["Al Centre de la Propietat Forestal", "CENTRE-DE-LA-PROPIETAT-FORESTAL"],
]);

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

function parseAmount(val: string | undefined): number {
  if (!val) return 0;
  const num = parseFloat(val);
  return isNaN(num) ? 0 : num;
}

function esc(val: string | null | undefined): string {
  if (val === null || val === undefined) return "NULL";
  return "'" + val.replace(/'/g, "''").replace(/\\/g, "\\\\") + "'";
}

function escNum(val: number | null): string {
  if (val === null || val === undefined) return "0";
  return String(val);
}

function runSQL(label: string, sql: string): string {
  try {
    const result = execSync(
      `docker exec -i ${DB_CONTAINER} psql -U postgres -t -A`,
      { input: sql, stdio: ["pipe", "pipe", "pipe"], maxBuffer: 50 * 1024 * 1024 }
    );
    return result.toString().trim();
  } catch (e: any) {
    const stderr = e.stderr?.toString().trim() || "";
    if (stderr && !stderr.includes("NOTICE") && !stderr.includes("duplicate key")) {
      console.error(`  SQL error (${label}): ${stderr.substring(0, 300)}`);
    }
    return e.stdout?.toString().trim() || "";
  }
}

function runSQLFile(label: string, sql: string): string {
  const tmpFile = join(tmpdir(), `menjometre_pressupostos_${Date.now()}.sql`);
  try {
    writeFileSync(tmpFile, sql, "utf8");
    const result = execSync(
      `cat "${tmpFile}" | docker exec -i ${DB_CONTAINER} psql -U postgres -t -A 2>&1`,
      { stdio: ["pipe", "pipe", "pipe"], maxBuffer: 50 * 1024 * 1024 }
    );
    const output = result.toString().trim();
    if (output.includes("ERROR")) {
      console.error(`  SQL error (${label}): ${output.substring(0, 500)}`);
    }
    return output;
  } catch (e: any) {
    const stderr = e.stderr?.toString().trim() || "";
    const stdout = e.stdout?.toString().trim() || "";
    if (stderr) {
      console.error(`  SQL file error (${label}): ${stderr.substring(0, 500)}`);
    }
    if (stdout && stdout.includes("ERROR")) {
      console.error(`  SQL stdout error (${label}): ${stdout.substring(0, 500)}`);
    }
    return stdout;
  } finally {
    try { unlinkSync(tmpFile); } catch {}
  }
}

// ============================================================
// Entity matching
// ============================================================

/**
 * Parse entity name from the budget line `aplicaci` field.
 * Budget lines look like:
 *   "A la Corporació Catalana de Mitjans Audiovisuals (CCMA)"
 *   "Al Servei Català de la Salut"
 *   "A l'Institut Català de la Salut (ICS)"
 */
function shouldSkip(aplicaci: string): boolean {
  const lower = aplicaci.toLowerCase();
  return SKIP_PATTERNS.some(pattern => lower.includes(pattern));
}

function extractEntityName(aplicaci: string): string {
  // Strip common prefixes
  let name = aplicaci
    .replace(/^A la\s+/i, "")
    .replace(/^Al\s+/i, "")
    .replace(/^A l'/i, "")
    .replace(/^A\s+/i, "")
    .trim();

  // Strip trailing parenthetical abbreviations for slug matching
  // But keep the full name for display
  return name;
}

function matchEntity(aplicaci: string): { slug: string; name: string } | null {
  // Tier 1: exact manual mapping
  const mappedSlug = ENTITY_MAPPING.get(aplicaci);
  if (mappedSlug) {
    return { slug: mappedSlug, name: extractEntityName(aplicaci) };
  }

  // Also try with common variations
  for (const [key, slug] of ENTITY_MAPPING.entries()) {
    if (aplicaci.startsWith(key)) {
      return { slug, name: extractEntityName(aplicaci) };
    }
  }

  // Tier 2: automatic slug matching
  if (shouldSkip(aplicaci)) return null;

  const entityName = extractEntityName(aplicaci);
  if (!entityName || entityName.length < 3) return null;

  // Strip parenthetical abbreviations for slugification
  const nameForSlug = entityName.replace(/\s*\([^)]+\)\s*$/, "").trim();
  const slug = slugify(nameForSlug);

  if (!slug || slug.length < 3) return null;

  return { slug, name: entityName };
}

// ============================================================
// SODA API client
// ============================================================

async function fetchSodaPage(offset: number, year?: string): Promise<SodaBudgetRecord[]> {
  const whereClause = [
    `cap_tol in('${TRANSFER_CHAPTERS.join("','")}')`,
    `mes='12 Desembre'`,
    year ? `exercici='${year}'` : null,
  ].filter(Boolean).join(" AND ");

  const params = new URLSearchParams({
    $where: whereClause,
    $limit: String(BATCH_SIZE),
    $offset: String(offset),
    $order: "exercici,aplicaci",
  });

  const url = `${SODA_BASE}?${params}`;

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      await sleep(RATE_LIMIT_MS);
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

      return (await response.json()) as SodaBudgetRecord[];
    } catch (err) {
      if (attempt === MAX_RETRIES) throw err;
      const delay = RETRY_DELAY_MS * Math.pow(2, attempt - 1);
      console.warn(`  Fetch error: ${(err as Error).message}, retrying...`);
      await sleep(delay);
    }
  }

  throw new Error("Unreachable");
}

// ============================================================
// Processing + SQL insert
// ============================================================

interface BudgetRow {
  entity_slug: string;
  entity_name: string;
  budget_name_raw: string;
  fiscal_year: number;
  budget_chapter: string;
  department: string;
  budget_line: string;
  initial_budget: number;
  approved_budget: number;
  executed_amount: number;
}

function processRecords(records: SodaBudgetRecord[]): { rows: BudgetRow[]; skipped: number; unmatched: string[] } {
  const rows: BudgetRow[] = [];
  let skipped = 0;
  const unmatchedSet = new Set<string>();

  for (const record of records) {
    const aplicaci = record.aplicaci?.trim();
    if (!aplicaci) { skipped++; continue; }

    const year = parseInt(record.exercici || "0", 10);
    if (year < 2014 || year > 2030) { skipped++; continue; }

    const executed = parseAmount(record.obligacions_reconegudes);
    const approved = parseAmount(record.pressupost_definitiu);
    const initial = parseAmount(record.cr_dits_inicials);

    // Skip zero-amount lines
    if (executed === 0 && approved === 0) { skipped++; continue; }

    // Skip generic/multi-recipient lines
    if (shouldSkip(aplicaci)) { skipped++; continue; }

    // Match entity
    const match = matchEntity(aplicaci);
    if (!match) {
      unmatchedSet.add(`${aplicaci} (${(executed / 1e6).toFixed(1)}M)`);
      skipped++;
      continue;
    }

    rows.push({
      entity_slug: match.slug,
      entity_name: match.name,
      budget_name_raw: aplicaci,
      fiscal_year: year,
      budget_chapter: record.cap_tol || "Transferències corrents",
      department: record.secci || "Desconegut",
      budget_line: aplicaci,
      initial_budget: initial,
      approved_budget: approved,
      executed_amount: executed,
    });
  }

  return { rows, skipped, unmatched: Array.from(unmatchedSet) };
}

function upsertEntities(rows: BudgetRow[]): number {
  const entityMap = new Map<string, string>();
  for (const row of rows) {
    if (!entityMap.has(row.entity_slug)) {
      entityMap.set(row.entity_slug, row.entity_name);
    }
  }

  const entities = Array.from(entityMap.entries());
  if (entities.length === 0) return 0;

  for (let i = 0; i < entities.length; i += SQL_BATCH) {
    const chunk = entities.slice(i, i + SQL_BATCH);
    const values = chunk.map(([slug, name]) =>
      `(${esc(slug)}, ${esc(name)}, TRUE)`
    ).join(",\n");

    runSQLFile("upsert entities", `
      INSERT INTO entities (slug, name, is_public_entity)
      VALUES ${values}
      ON CONFLICT (slug) DO UPDATE SET
        is_public_entity = TRUE,
        updated_at = NOW();
    `);
  }

  return entities.length;
}

function insertBudgetTransfers(rows: BudgetRow[]): { inserted: number } {
  if (rows.length === 0) return { inserted: 0 };

  // Deduplicate: same (entity_slug, fiscal_year, budget_line, department) → keep highest executed_amount
  const dedup = new Map<string, BudgetRow>();
  for (const row of rows) {
    const key = `${row.entity_slug}|${row.fiscal_year}|${row.budget_line}|${row.department}`;
    const existing = dedup.get(key);
    if (!existing || row.executed_amount > existing.executed_amount) {
      dedup.set(key, row);
    }
  }
  const uniqueRows = Array.from(dedup.values());
  console.log(`  Deduped: ${rows.length} → ${uniqueRows.length} unique rows`);

  let total = 0;

  for (let i = 0; i < uniqueRows.length; i += SQL_BATCH) {
    const chunk = uniqueRows.slice(i, i + SQL_BATCH);
    const values = chunk.map(r =>
      `(${esc(r.entity_slug)}, ${esc(r.budget_name_raw)}, ${r.fiscal_year}, ${esc(r.budget_chapter)}, ${esc(r.department)}, ${esc(r.budget_line)}, ${escNum(r.initial_budget)}, ${escNum(r.approved_budget)}, ${escNum(r.executed_amount)})`
    ).join(",\n");

    const result = runSQLFile("insert budget_transfers", `
      INSERT INTO budget_transfers (entity_slug, budget_name_raw, fiscal_year, budget_chapter, department, budget_line, initial_budget, approved_budget, executed_amount)
      VALUES ${values}
      ON CONFLICT (entity_slug, fiscal_year, budget_line, department) WHERE entity_slug IS NOT NULL DO UPDATE SET
        initial_budget = EXCLUDED.initial_budget,
        approved_budget = EXCLUDED.approved_budget,
        executed_amount = EXCLUDED.executed_amount;
    `);

    const insertCount = (result.match(/INSERT/g) || []).length;
    total += chunk.length;
  }

  // Backfill entity_id
  runSQL("backfill entity_id", `
    UPDATE budget_transfers bt SET entity_id = e.id
    FROM entities e WHERE bt.entity_slug = e.slug AND bt.entity_id IS NULL;
  `);

  return { inserted: total };
}

// ============================================================
// Main
// ============================================================

async function main() {
  const args = process.argv.slice(2);
  const isDryRun = args.includes("--dry-run");
  const skipAggregation = args.includes("--skip-aggregation");

  console.log("=== Menjometre Budget Transfers Sync ===");
  console.log(`Mode: ${isDryRun ? "DRY RUN" : "LIVE"}`);
  console.log(`Source: ${SODA_BASE}`);
  console.log(`Filter: Transfer chapters, December snapshots only\n`);

  let totalFetched = 0;
  let totalProcessed = 0;
  let totalSkipped = 0;
  let totalEntities = 0;
  const allUnmatched: string[] = [];

  // Fetch all pages
  let offset = 0;
  let allRows: BudgetRow[] = [];

  while (true) {
    console.log(`  Fetching offset ${offset}...`);
    const records = await fetchSodaPage(offset);
    console.log(`  Got ${records.length} records`);
    totalFetched += records.length;

    if (records.length === 0) break;

    const { rows, skipped, unmatched } = processRecords(records);
    allRows.push(...rows);
    totalSkipped += skipped;
    allUnmatched.push(...unmatched);

    if (records.length < BATCH_SIZE) break;
    offset += BATCH_SIZE;
  }

  console.log(`\n  Total fetched: ${totalFetched}`);
  console.log(`  Matched rows: ${allRows.length}`);
  console.log(`  Skipped: ${totalSkipped}`);

  if (allUnmatched.length > 0) {
    console.log(`\n  UNMATCHED budget lines (${allUnmatched.length}):`);
    // Sort by amount (desc) and show top 30
    const sorted = allUnmatched.sort((a, b) => {
      const amtA = parseFloat(a.match(/\(([0-9.]+)M\)/)?.[1] || "0");
      const amtB = parseFloat(b.match(/\(([0-9.]+)M\)/)?.[1] || "0");
      return amtB - amtA;
    });
    for (const name of sorted.slice(0, 30)) {
      console.log(`    - ${name}`);
    }
    if (sorted.length > 30) {
      console.log(`    ... and ${sorted.length - 30} more`);
    }
  }

  if (isDryRun) {
    console.log("\n  DRY RUN — no data written.");
    // Show summary by year
    const byYear = new Map<number, { count: number; amount: number }>();
    for (const row of allRows) {
      const entry = byYear.get(row.fiscal_year) || { count: 0, amount: 0 };
      entry.count++;
      entry.amount += row.executed_amount;
      byYear.set(row.fiscal_year, entry);
    }
    console.log("\n  By year:");
    for (const [year, data] of Array.from(byYear.entries()).sort((a, b) => a[0] - b[0])) {
      console.log(`    ${year}: ${data.count} lines, ${(data.amount / 1e9).toFixed(2)}B EUR`);
    }
    return;
  }

  // Upsert entities
  console.log("\n  Upserting entities...");
  totalEntities = upsertEntities(allRows);
  console.log(`  Upserted ${totalEntities} entities`);

  // Insert budget transfers
  console.log("  Inserting budget transfers...");
  const { inserted } = insertBudgetTransfers(allRows);
  console.log(`  Inserted/updated ${inserted} budget transfer rows`);

  if (!skipAggregation) {
    // Quick aggregation of budget transfers per entity
    console.log("\n  Aggregating budget transfers per entity...");
    runSQL("aggregate budget transfers", `
      WITH bt_agg AS (
        SELECT entity_id, SUM(executed_amount) as total_bt
        FROM budget_transfers
        WHERE entity_id IS NOT NULL
        GROUP BY entity_id
      )
      UPDATE entities e SET
        total_budget_transfers = COALESCE(bt_agg.total_bt, 0),
        updated_at = NOW()
      FROM bt_agg WHERE e.id = bt_agg.entity_id;
    `);

    // Update total_public_funds to include budget transfers
    console.log("  Updating total_public_funds...");
    runSQL("update total_public_funds", `
      UPDATE entities SET
        total_public_funds = COALESCE(total_amount, 0) + COALESCE(total_contract_amount, 0) + COALESCE(total_budget_transfers, 0)
      WHERE total_budget_transfers > 0;
    `);

    // Show top 10
    const top10 = runSQL("top 10", `
      SELECT name, slug, total_budget_transfers
      FROM entities
      WHERE total_budget_transfers > 0
      ORDER BY total_budget_transfers DESC
      LIMIT 10;
    `);
    console.log("\n  Top 10 budget transfer recipients:");
    for (const line of top10.split("\n").filter(l => l.trim())) {
      const parts = line.split("|");
      if (parts.length >= 3) {
        const name = parts[0].trim();
        const amount = parseFloat(parts[2].trim());
        console.log(`    ${(amount / 1e6).toFixed(1)}M EUR — ${name}`);
      }
    }
  }

  console.log("\n=== Done ===");
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
