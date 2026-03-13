/**
 * Tercer Sector Classification Script
 *
 * Classifies entities as Tercer Sector using authoritative Catalan registries:
 *   Layer 1: Registre d'Empreses d'Inserció (d9jt-yqkn) — all are Tercer Sector
 *   Layer 1: Registre de Centres Especials de Treball (pr46-nkms) — all are Tercer Sector
 *   Layer 2: Registre d'Entitats Jurídiques (y6fz-g3ff) — filtered by social classifications
 *   Layer 3: CIF heuristic fallback for unmatched JSA entities
 *
 * Usage: npx tsx scripts/sync-tercer-sector.ts [--dry-run]
 */

import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";
config({ path: ".env.local" });

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const SODA_BASE = "https://analisi.transparenciacatalunya.cat/resource";

// ============================================================
// SODA API helpers
// ============================================================

async function sodaFetchAll<T>(datasetId: string, where?: string): Promise<T[]> {
  const results: T[] = [];
  let offset = 0;
  const limit = 1000;

  while (true) {
    const params = new URLSearchParams({
      $limit: String(limit),
      $offset: String(offset),
    });
    if (where) params.set("$where", where);

    const url = `${SODA_BASE}/${datasetId}.json?${params}`;
    console.log(`  Fetching ${datasetId} offset=${offset}...`);

    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`SODA ${datasetId} HTTP ${res.status}: ${await res.text()}`);
    }

    const batch: T[] = await res.json();
    if (batch.length === 0) break;
    results.push(...batch);
    offset += batch.length;

    if (batch.length < limit) break;

    // Polite rate limit
    await new Promise((r) => setTimeout(r, 200));
  }

  return results;
}

// ============================================================
// Registry types
// ============================================================

interface EmpresaInsercio {
  nif_: string;
  nom_empresa: string;
  [key: string]: string;
}

interface CentreEspecial {
  nif: string;
  nom: string;
  [key: string]: string;
}

interface EntitatJuridica {
  cif: string;
  denominacio: string;
  classificacio_general: string;
  tipus_entitat: string;
  [key: string]: string;
}

// ============================================================
// Classification logic
// ============================================================

interface TercerSectorMatch {
  source: string;
  classification: string;
}

async function buildRegistryLookup(): Promise<Map<string, TercerSectorMatch>> {
  const lookup = new Map<string, TercerSectorMatch>();

  // Layer 1a: Empreses d'Inserció (all are Tercer Sector)
  console.log("\n=== Layer 1a: Empreses d'Inserció (d9jt-yqkn) ===");
  const empreses = await sodaFetchAll<EmpresaInsercio>("d9jt-yqkn");
  console.log(`  Found ${empreses.length} records`);
  for (const e of empreses) {
    const cif = (e.nif_ || "").trim().toUpperCase();
    if (cif) {
      lookup.set(cif, {
        source: "registre_empreses_insercio",
        classification: "Empresa d'inserció",
      });
    }
  }

  // Layer 1b: Centres Especials de Treball (all are Tercer Sector)
  console.log("\n=== Layer 1b: Centres Especials de Treball (pr46-nkms) ===");
  const centres = await sodaFetchAll<CentreEspecial>("pr46-nkms");
  console.log(`  Found ${centres.length} records`);
  for (const c of centres) {
    const cif = (c.nif || "").trim().toUpperCase();
    if (cif) {
      lookup.set(cif, {
        source: "registre_centres_especials_treball",
        classification: "Centre especial de treball",
      });
    }
  }

  // Layer 2: Registre d'Entitats Jurídiques — social classifications only
  console.log("\n=== Layer 2: Entitats Jurídiques socials (y6fz-g3ff) ===");

  // Filter: social-related classifications + non-profit entity types
  const socialWhere = [
    "(classificacio_general LIKE '%Assist%social%'",
    "OR classificacio_general LIKE '%Assistencial%'",
    "OR classificacio_general LIKE '%drets c%vics, socials%'",
    "OR classificacio_general LIKE '%Salut%')",
    "AND (tipus_entitat = 'Associació'",
    "OR tipus_entitat = 'Fundació'",
    "OR tipus_entitat = 'Federació'",
    "OR tipus_entitat = 'Entitat religiosa')",
  ].join(" ");

  const entitats = await sodaFetchAll<EntitatJuridica>("y6fz-g3ff", socialWhere);
  console.log(`  Found ${entitats.length} records`);

  let layer2New = 0;
  for (const e of entitats) {
    const cif = (e.cif || "").trim().toUpperCase();
    if (cif && !lookup.has(cif)) {
      lookup.set(cif, {
        source: "registre_entitats_juridiques",
        classification: e.classificacio_general || "Entitat social",
      });
      layer2New++;
    }
  }
  console.log(`  New CIFs from Layer 2: ${layer2New}`);

  console.log(`\nTotal registry CIFs: ${lookup.size}`);
  return lookup;
}

// Layer 3: CIF heuristic — same logic as migration 20260312000008 but only for unmatched
const PUBLIC_NAME_PATTERNS = [
  "AJUNTAMENT",
  "DIPUTACI",
  "CONSELL COMARCAL",
  "MANCOMUNITAT",
  "CONSORCI ",
  "UNIVERSITAT ",
  "GENERALITAT",
  "PATRONAT ",
  "DEPARTAMENT ",
  "ORGANISME AUTONOM",
];

function isHeuristicTercerSector(cif: string | null, name: string, beneficiaryType: string | null): boolean {
  if (beneficiaryType !== "JSA") return false;
  if (!cif) return false;
  const prefix = cif.charAt(0).toUpperCase();
  if (["P", "Q", "S"].includes(prefix)) return false;
  const upper = name.toUpperCase();
  for (const pattern of PUBLIC_NAME_PATTERNS) {
    if (upper.includes(pattern)) return false;
  }
  // Special case: INSTITUT at start
  if (upper.startsWith("INSTITUT ")) return false;
  return true;
}

// ============================================================
// Main
// ============================================================

async function main() {
  const isDryRun = process.argv.includes("--dry-run");

  console.log("=== Tercer Sector Classification ===");
  console.log(`Mode: ${isDryRun ? "DRY RUN" : "LIVE"}`);

  // Step 1: Build registry lookup
  const lookup = await buildRegistryLookup();

  // Step 2: Reset all tercer sector flags
  if (!isDryRun) {
    console.log("\nResetting is_tercer_sector for all entities...");
    // Reset in batches via cursor
    let resetCount = 0;
    let lastId = "00000000-0000-0000-0000-000000000000";
    while (true) {
      const { data: batch } = await supabase
        .from("entities")
        .select("id")
        .eq("is_tercer_sector", true)
        .order("id", { ascending: true })
        .gt("id", lastId)
        .limit(1000);

      if (!batch || batch.length === 0) break;

      const ids = batch.map((e: { id: string }) => e.id);
      await supabase
        .from("entities")
        .update({
          is_tercer_sector: false,
          tercer_sector_source: null,
          tercer_sector_classification: null,
        })
        .in("id", ids);

      resetCount += ids.length;
      lastId = batch[batch.length - 1].id;
      if (batch.length < 1000) break;
    }
    console.log(`  Reset ${resetCount} entities`);
  }

  // Step 3: Cursor-paginate through entities with CIF, match against lookup
  console.log("\n=== Matching entities against registries ===");
  let lastId = "00000000-0000-0000-0000-000000000000";
  let matchedRegistry = 0;
  let matchedHeuristic = 0;
  let totalProcessed = 0;

  while (true) {
    const { data: batch } = await supabase
      .from("entities")
      .select("id, cif, name, beneficiary_type")
      .order("id", { ascending: true })
      .gt("id", lastId)
      .limit(1000);

    if (!batch || batch.length === 0) break;
    totalProcessed += batch.length;

    const registryUpdates: { id: string; source: string; classification: string }[] = [];
    const heuristicUpdates: string[] = [];

    for (const entity of batch) {
      const cif = (entity.cif || "").trim().toUpperCase();

      // Layer 1+2: Registry match
      if (cif && lookup.has(cif)) {
        const match = lookup.get(cif)!;
        registryUpdates.push({
          id: entity.id,
          source: match.source,
          classification: match.classification,
        });
        continue;
      }

      // Layer 3: Heuristic fallback
      if (isHeuristicTercerSector(entity.cif, entity.name, entity.beneficiary_type)) {
        heuristicUpdates.push(entity.id);
      }
    }

    // Apply registry updates
    if (!isDryRun && registryUpdates.length > 0) {
      for (const upd of registryUpdates) {
        await supabase
          .from("entities")
          .update({
            is_tercer_sector: true,
            tercer_sector_source: upd.source,
            tercer_sector_classification: upd.classification,
          })
          .eq("id", upd.id);
      }
    }
    matchedRegistry += registryUpdates.length;

    // Apply heuristic updates
    if (!isDryRun && heuristicUpdates.length > 0) {
      await supabase
        .from("entities")
        .update({
          is_tercer_sector: true,
          tercer_sector_source: "cif_heuristic",
          tercer_sector_classification: "JSA (heurística CIF)",
        })
        .in("id", heuristicUpdates);
    }
    matchedHeuristic += heuristicUpdates.length;

    lastId = batch[batch.length - 1].id;
    if (totalProcessed % 10000 < 1000) {
      console.log(`  Processed ${totalProcessed.toLocaleString()} entities (registry: ${matchedRegistry}, heuristic: ${matchedHeuristic})...`);
    }

    if (batch.length < 1000) break;
  }

  // Summary
  console.log("\n=== Summary ===");
  console.log(`Total entities processed: ${totalProcessed.toLocaleString()}`);
  console.log(`Registry matches: ${matchedRegistry.toLocaleString()}`);
  console.log(`Heuristic matches: ${matchedHeuristic.toLocaleString()}`);
  console.log(`Total Tercer Sector: ${(matchedRegistry + matchedHeuristic).toLocaleString()}`);

  if (isDryRun) {
    console.log("\nDRY RUN — no changes written to database");
  } else {
    // Verify
    const { count } = await supabase
      .from("entities")
      .select("id", { count: "exact", head: true })
      .eq("is_tercer_sector", true);
    console.log(`\nVerification: ${count} entities with is_tercer_sector=true`);

    // Breakdown by source
    for (const source of [
      "registre_empreses_insercio",
      "registre_centres_especials_treball",
      "registre_entitats_juridiques",
      "cif_heuristic",
    ]) {
      const { count: srcCount } = await supabase
        .from("entities")
        .select("id", { count: "exact", head: true })
        .eq("tercer_sector_source", source);
      console.log(`  ${source}: ${srcCount}`);
    }
  }
}

main().catch((err) => {
  console.error("FATAL:", err);
  process.exit(1);
});
