/**
 * Enrich entities with cooperative registry data from Generalitat.
 *
 * Source: SODA dataset euku-fzbx (Registre de Cooperatives de Catalunya)
 * Fields: cif, classe_de_cooperativa, ccae, descripci_ccae, sector,
 *         adre_a, codi_postal, municipi, comarca, prov_ncia,
 *         n_mero_d_inscripci, data_d_inscripci, total_socis_inicials
 * Matching: by CIF (exact match).
 *
 * Does NOT overwrite fields already populated by y6fz-g3ff (Registre d'Entitats).
 *
 * Usage:
 *   npx tsx scripts/enrich-cooperatives.ts --dry-run
 *   npx tsx scripts/enrich-cooperatives.ts --limit=100
 *   npx tsx scripts/enrich-cooperatives.ts
 */

import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import { execSync } from "child_process";
import * as fs from "fs";
import * as path from "path";

config({ path: ".env.local" });

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const DRY_RUN = process.argv.includes("--dry-run");
const LIMIT = (() => {
  const arg = process.argv.find((a) => a.startsWith("--limit="));
  return arg ? parseInt(arg.split("=")[1], 10) : 0;
})();

const SODA_URL =
  "https://analisi.transparenciacatalunya.cat/resource/euku-fzbx.json";
const SODA_FIELDS = [
  "cif",
  "classe_de_cooperativa",
  "ccae",
  "descripci_ccae",
  "sector",
  "adre_a",
  "codi_postal",
  "municipi",
  "comarca",
  "prov_ncia",
  "n_mero_d_inscripci",
  "data_d_inscripci",
  "total_socis_inicials",
].join(",");

const BATCH_SIZE = 50_000;
const MAX_RETRIES = 3;
const BASE_DELAY_MS = 2_000;
const SQL_BATCH = 500;

interface CoopRecord {
  cif?: string;
  classe_de_cooperativa?: string;
  ccae?: string;
  descripci_ccae?: string;
  sector?: string;
  adre_a?: string;
  codi_postal?: string;
  municipi?: string;
  comarca?: string;
  prov_ncia?: string;
  n_mero_d_inscripci?: string;
  data_d_inscripci?: string;
  total_socis_inicials?: string;
}

async function fetchSodaAll(): Promise<CoopRecord[]> {
  const all: CoopRecord[] = [];
  let offset = 0;

  const headers: Record<string, string> = { Accept: "application/json" };
  const appToken = process.env.SODA_APP_TOKEN;
  if (appToken) headers["X-App-Token"] = appToken;

  while (true) {
    const params = new URLSearchParams({
      $select: SODA_FIELDS,
      $limit: String(BATCH_SIZE),
      $offset: String(offset),
      $order: ":id",
    });

    const url = `${SODA_URL}?${params}`;
    let res: Response | null = null;

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      try {
        res = await fetch(url, { headers });
        if (res.ok) break;
        if (
          (res.status === 429 || res.status >= 500) &&
          attempt < MAX_RETRIES
        ) {
          const delay = BASE_DELAY_MS * Math.pow(2, attempt);
          console.warn(`  SODA ${res.status}, retrying in ${delay}ms...`);
          await new Promise((r) => setTimeout(r, delay));
          continue;
        }
        throw new Error(`SODA API error: ${res.status} ${res.statusText}`);
      } catch (err) {
        if (
          attempt < MAX_RETRIES &&
          (err as Error).message?.includes("fetch")
        ) {
          await new Promise((r) =>
            setTimeout(r, BASE_DELAY_MS * Math.pow(2, attempt))
          );
          continue;
        }
        throw err;
      }
    }

    const data = (await res!.json()) as CoopRecord[];
    all.push(...data);
    console.log(`  Fetched ${all.length} cooperative records...`);
    if (data.length < BATCH_SIZE) break;
    offset += BATCH_SIZE;
  }

  return all;
}

function formatDate(iso?: string): string | null {
  if (!iso) return null;
  const match = iso.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : null;
}

function stripParentheses(val?: string): string | null {
  if (!val) return null;
  return val.replace(/[()]/g, "").trim() || null;
}

function escapeSql(val: string | null | undefined): string {
  if (val == null) return "NULL";
  const escaped = val.replace(/\\/g, "\\\\").replace(/'/g, "''");
  return `'${escaped}'`;
}

function parseMemberCount(val?: string): number | null {
  if (!val) return null;
  const n = parseInt(val, 10);
  return isNaN(n) ? null : n;
}

interface EntityRow {
  id: string;
  cif: string;
  registry_tipus_entitat: string | null;
  classification_specific: string | null;
  classification_general: string | null;
  registry_address: string | null;
  registry_postal_code: string | null;
  registry_municipality: string | null;
  registry_comarca: string | null;
  registry_province: string | null;
  registry_num_inscripcio: string | null;
  registration_date: string | null;
  member_count: number | null;
  in_official_registry: boolean;
  registry_enriched_at: string | null;
}

async function loadEntities(): Promise<EntityRow[]> {
  const result: EntityRow[] = [];
  let lastId = "00000000-0000-0000-0000-000000000000";

  while (true) {
    const { data } = await supabase
      .from("entities")
      .select(
        "id, cif, registry_tipus_entitat, classification_specific, classification_general, registry_address, registry_postal_code, registry_municipality, registry_comarca, registry_province, registry_num_inscripcio, registration_date, member_count, in_official_registry, registry_enriched_at"
      )
      .not("cif", "is", null)
      .order("id", { ascending: true })
      .gt("id", lastId)
      .limit(1000);

    if (!data || data.length === 0) break;
    for (const e of data) {
      if (e.cif) result.push(e as EntityRow);
    }
    lastId = data[data.length - 1].id;
  }

  return result;
}

async function main() {
  console.log("=== Cooperative Registry Enrichment (euku-fzbx) ===\n");
  if (DRY_RUN) console.log("[DRY RUN — no DB writes]\n");

  // Step 1: Fetch SODA cooperative registry
  console.log("Step 1: Fetching cooperative registry from SODA...");
  const records = await fetchSodaAll();
  console.log(`  Total: ${records.length} records\n`);

  // Step 2: Build CIF map
  console.log("Step 2: Building CIF index...");
  const cifMap = new Map<string, CoopRecord>();
  let skipped = 0;
  for (const r of records) {
    const cif = r.cif?.trim().toUpperCase();
    if (!cif || cif.length < 5) {
      skipped++;
      continue;
    }
    if (!cifMap.has(cif)) {
      cifMap.set(cif, r);
    }
  }
  console.log(`  ${cifMap.size} unique CIFs indexed (${skipped} skipped)\n`);

  // Step 3: Load entities with CIF
  console.log("Step 3: Loading entities with CIF...");
  const entities = await loadEntities();
  console.log(`  ${entities.length} entities with CIF\n`);

  // Step 4: Match and build SQL updates
  console.log("Step 4: Matching entities to cooperative registry...");
  const sqlStatements: string[] = [];
  let matched = 0;

  for (const ent of entities) {
    const cif = ent.cif.toUpperCase().trim();
    const coop = cifMap.get(cif);
    if (!coop) continue;

    matched++;
    if (LIMIT > 0 && matched > LIMIT) break;

    const sets: string[] = [
      `is_cooperative = true`,
      `cooperative_class = ${escapeSql(coop.classe_de_cooperativa)}`,
      `cooperative_ccae = ${escapeSql(stripParentheses(coop.ccae))}`,
      `in_official_registry = true`,
      `registry_enriched_at = NOW()`,
    ];

    // Address fields — always overwrite from cooperative registry
    if (coop.adre_a) {
      sets.push(`registry_address = ${escapeSql(coop.adre_a)}`);
    }
    if (coop.codi_postal) {
      sets.push(
        `registry_postal_code = ${escapeSql(stripParentheses(coop.codi_postal))}`
      );
    }
    if (coop.municipi) {
      sets.push(`registry_municipality = ${escapeSql(coop.municipi)}`);
    }
    if (coop.comarca) {
      sets.push(`registry_comarca = ${escapeSql(coop.comarca)}`);
    }
    if (coop.prov_ncia) {
      sets.push(`registry_province = ${escapeSql(coop.prov_ncia)}`);
    }
    if (coop.n_mero_d_inscripci) {
      sets.push(
        `registry_num_inscripcio = ${escapeSql(coop.n_mero_d_inscripci)}`
      );
    }

    // Conditional fields — only set if NULL (don't overwrite y6fz-g3ff data)
    if (!ent.registry_tipus_entitat && coop.classe_de_cooperativa) {
      sets.push(
        `registry_tipus_entitat = ${escapeSql(coop.classe_de_cooperativa)}`
      );
    }
    if (!ent.classification_specific && coop.descripci_ccae) {
      sets.push(
        `classification_specific = ${escapeSql(coop.descripci_ccae)}`
      );
    }
    if (!ent.classification_general && coop.sector) {
      sets.push(`classification_general = ${escapeSql(coop.sector)}`);
    }

    const regDate = formatDate(coop.data_d_inscripci);
    if (!ent.registration_date && regDate) {
      sets.push(`registration_date = ${escapeSql(regDate)}`);
    }

    const memberCount = parseMemberCount(coop.total_socis_inicials);
    if (memberCount != null) {
      sets.push(`member_count = ${memberCount}`);
    }

    sqlStatements.push(
      `UPDATE entities SET ${sets.join(", ")} WHERE id = '${ent.id}';`
    );
  }

  console.log(`  ${matched} matches found\n`);

  if (DRY_RUN) {
    console.log("[DRY RUN] Would write", sqlStatements.length, "updates");
    if (sqlStatements.length > 0) {
      console.log("\nSample SQL:");
      console.log(sqlStatements[0]);
      console.log("\n...");
      console.log(sqlStatements[sqlStatements.length - 1]);
    }
    return;
  }

  if (sqlStatements.length === 0) {
    console.log("No matches — nothing to write.");
    return;
  }

  // Step 5: Write via direct SQL in batches
  console.log("Step 5: Writing to DB via SQL...");
  let written = 0;

  for (let i = 0; i < sqlStatements.length; i += SQL_BATCH) {
    const batch = sqlStatements.slice(i, i + SQL_BATCH);
    const sql = batch.join("\n");

    const tmpFile = path.join("/tmp", `coop_enrich_${i}.sql`);
    fs.writeFileSync(tmpFile, sql);

    try {
      execSync(
        `cat ${tmpFile} | docker exec -i supabase_db_Menjometre psql -U postgres -d postgres`,
        { stdio: "pipe", timeout: 60_000 }
      );
      written += batch.length;
      if (written % 1000 === 0 || i + SQL_BATCH >= sqlStatements.length) {
        console.log(
          `  Written ${written}/${sqlStatements.length} updates...`
        );
      }
    } catch (err: any) {
      console.error(
        `  SQL batch error at offset ${i}:`,
        err.stderr?.toString().trim().slice(0, 200)
      );
    } finally {
      fs.unlinkSync(tmpFile);
    }
  }

  console.log(`\n  Done: ${written} entities enriched as cooperatives`);
  console.log("\n=== Cooperative Registry Enrichment Complete ===");
}

main().catch(console.error);
