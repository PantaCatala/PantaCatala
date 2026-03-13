/**
 * Enrich entities with official registry profile data from the Generalitat.
 *
 * Source: SODA dataset y6fz-g3ff (Registre d'Entitats de Catalunya)
 * Fields: classificacio, finalitats, fundadors, pagina_web, tipus_entitat, address, etc.
 * Matching: by CIF (exact match).
 *
 * Performance: Fetches ~90K registry records (2 API calls), writes ~37K updates via SQL.
 *
 * Usage:
 *   npx tsx scripts/enrich-registry-profile.ts --dry-run
 *   npx tsx scripts/enrich-registry-profile.ts --limit=100
 *   npx tsx scripts/enrich-registry-profile.ts --full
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

const SODA_REGISTRY = "https://analisi.transparenciacatalunya.cat/resource/y6fz-g3ff.json";
const SODA_FIELDS = [
  "cif", "classificacio_general", "classificacio_especifica",
  "contingut_finalitats", "finalitats2", "finalitats3",
  "fundadors", "pagina_web", "tipus_entitat", "num_inscripcio",
  "data_inscripcio", "adreca", "nom_poblacio", "codi_postal",
  "nom_provincia", "nom_comarca", "telefon",
].join(",");

const BATCH_SIZE = 50_000;
const MAX_RETRIES = 3;
const BASE_DELAY_MS = 2_000;

interface RegistryRecord {
  cif?: string;
  classificacio_general?: string;
  classificacio_especifica?: string;
  contingut_finalitats?: string;
  finalitats2?: string;
  finalitats3?: string;
  fundadors?: string;
  pagina_web?: string;
  tipus_entitat?: string;
  num_inscripcio?: string;
  data_inscripcio?: string;
  adreca?: string;
  nom_poblacio?: string;
  codi_postal?: string;
  nom_provincia?: string;
  nom_comarca?: string;
  telefon?: string;
}

async function fetchSodaAll(): Promise<RegistryRecord[]> {
  const all: RegistryRecord[] = [];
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

    const url = `${SODA_REGISTRY}?${params}`;
    let res: Response | null = null;

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      try {
        res = await fetch(url, { headers });
        if (res.ok) break;
        if ((res.status === 429 || res.status >= 500) && attempt < MAX_RETRIES) {
          const delay = BASE_DELAY_MS * Math.pow(2, attempt);
          console.warn(`  SODA ${res.status}, retrying in ${delay}ms...`);
          await new Promise((r) => setTimeout(r, delay));
          continue;
        }
        throw new Error(`SODA API error: ${res.status} ${res.statusText}`);
      } catch (err) {
        if (attempt < MAX_RETRIES && (err as Error).message?.includes("fetch")) {
          await new Promise((r) => setTimeout(r, BASE_DELAY_MS * Math.pow(2, attempt)));
          continue;
        }
        throw err;
      }
    }

    const data = (await res!.json()) as RegistryRecord[];
    all.push(...data);
    console.log(`  Fetched ${all.length} registry records...`);
    if (data.length < BATCH_SIZE) break;
    offset += BATCH_SIZE;
  }

  return all;
}

function concatFinalitats(r: RegistryRecord): string | null {
  const parts = [r.contingut_finalitats, r.finalitats2, r.finalitats3].filter(Boolean);
  return parts.length > 0 ? parts.join("\n\n") : null;
}

function formatDate(iso?: string): string | null {
  if (!iso) return null;
  // SODA dates come as ISO 8601 timestamps
  const match = iso.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : null;
}

function escapeSql(val: string | null | undefined): string {
  if (val == null) return "NULL";
  // Escape single quotes and backslashes
  const escaped = val.replace(/\\/g, "\\\\").replace(/'/g, "''");
  return `'${escaped}'`;
}

async function main() {
  console.log("=== Registry Profile Enrichment ===\n");
  if (DRY_RUN) console.log("[DRY RUN — no DB writes]\n");

  // Step 1: Fetch SODA registry
  console.log("Step 1: Fetching registry from SODA...");
  const records = await fetchSodaAll();
  console.log(`  Total: ${records.length} records\n`);

  // Step 2: Build CIF map (skip "No consta" and empty)
  console.log("Step 2: Building CIF index...");
  const cifMap = new Map<string, RegistryRecord>();
  let skipped = 0;
  for (const r of records) {
    const cif = r.cif?.trim();
    if (!cif || cif === "No consta" || cif.length < 5) {
      skipped++;
      continue;
    }
    // Keep first entry per CIF (most records are unique)
    if (!cifMap.has(cif)) {
      cifMap.set(cif, r);
    }
  }
  console.log(`  ${cifMap.size} unique CIFs indexed (${skipped} skipped)\n`);

  // Step 3: Load entity CIFs from DB
  console.log("Step 3: Loading entities with CIF...");
  const entityCifs: { id: string; cif: string }[] = [];
  let lastId = "00000000-0000-0000-0000-000000000000";
  while (true) {
    const { data } = await supabase
      .from("entities")
      .select("id, cif")
      .not("cif", "is", null)
      .order("id", { ascending: true })
      .gt("id", lastId)
      .limit(1000);
    if (!data || data.length === 0) break;
    for (const e of data) {
      if (e.cif) entityCifs.push({ id: e.id, cif: e.cif });
    }
    lastId = data[data.length - 1].id;
  }
  console.log(`  ${entityCifs.length} entities with CIF\n`);

  // Step 4: Match and build SQL updates
  console.log("Step 4: Matching entities to registry...");
  const sqlStatements: string[] = [];
  let matched = 0;

  for (const ent of entityCifs) {
    const reg = cifMap.get(ent.cif);
    if (!reg) continue;

    matched++;
    if (LIMIT > 0 && matched > LIMIT) break;

    const finalitats = concatFinalitats(reg);
    const regDate = formatDate(reg.data_inscripcio);

    const sets: string[] = [
      `registry_finalitats = ${escapeSql(finalitats)}`,
      `registry_fundadors = ${escapeSql(reg.fundadors)}`,
      `registry_tipus_entitat = ${escapeSql(reg.tipus_entitat)}`,
      `registry_phone = ${escapeSql(reg.telefon)}`,
      `registry_address = ${escapeSql(reg.adreca)}`,
      `registry_municipality = ${escapeSql(reg.nom_poblacio)}`,
      `registry_postal_code = ${escapeSql(reg.codi_postal)}`,
      `registry_province = ${escapeSql(reg.nom_provincia)}`,
      `registry_comarca = ${escapeSql(reg.nom_comarca)}`,
      `registry_num_inscripcio = ${escapeSql(reg.num_inscripcio)}`,
      `registry_enriched_at = NOW()`,
    ];

    // Overwrite classification/website/registration_date with official registry data
    if (reg.classificacio_general) {
      sets.push(`classification_general = ${escapeSql(reg.classificacio_general)}`);
    }
    if (reg.classificacio_especifica) {
      sets.push(`classification_specific = ${escapeSql(reg.classificacio_especifica)}`);
    }
    if (reg.pagina_web) {
      sets.push(`website = ${escapeSql(reg.pagina_web)}`);
    }
    if (regDate) {
      sets.push(`registration_date = ${escapeSql(regDate)}`);
    }

    sqlStatements.push(`UPDATE entities SET ${sets.join(", ")} WHERE id = '${ent.id}';`);
  }

  console.log(`  ${matched} matches found\n`);

  if (DRY_RUN) {
    console.log("[DRY RUN] Would write", sqlStatements.length, "updates");
    if (sqlStatements.length > 0) {
      console.log("\nSample SQL:");
      console.log(sqlStatements[0].slice(0, 500) + "...");
    }
    return;
  }

  if (sqlStatements.length === 0) {
    console.log("No matches — nothing to write.");
    return;
  }

  // Step 5: Write via direct SQL in batches (fast — single psql call per batch)
  console.log("Step 5: Writing to DB via SQL...");
  const SQL_BATCH = 500;
  let written = 0;

  for (let i = 0; i < sqlStatements.length; i += SQL_BATCH) {
    const batch = sqlStatements.slice(i, i + SQL_BATCH);
    const sql = batch.join("\n");

    // Write to temp file and pipe to psql
    const tmpFile = path.join("/tmp", `registry_enrich_${i}.sql`);
    fs.writeFileSync(tmpFile, sql);

    try {
      execSync(
        `cat ${tmpFile} | docker exec -i supabase_db_Menjometre psql -U postgres -d postgres`,
        { stdio: "pipe", timeout: 60_000 }
      );
      written += batch.length;
      if (written % 5000 === 0 || written === sqlStatements.length) {
        console.log(`  Written ${written}/${sqlStatements.length} updates...`);
      }
    } catch (err: any) {
      console.error(`  SQL batch error at offset ${i}:`, err.stderr?.toString().trim().slice(0, 200));
    } finally {
      fs.unlinkSync(tmpFile);
    }
  }

  console.log(`\n  Done: ${written} entities enriched with registry data`);
  console.log("\n=== Registry Profile Enrichment Complete ===");
}

main().catch(console.error);
