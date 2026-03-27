/**
 * Consolidate Abbreviation Duplicates
 *
 * Merges entities with abbreviated slug prefixes (AJUNT-, AJ-, FUND-, ASSOC-, etc.)
 * into their canonical full-name counterparts (AJUNTAMENT-, FUNDACIO-, ASSOCIACIO-, etc.).
 *
 * Safety: Uses direct slug prefix replacement (not re-slugification of names) and
 * validates CIF consistency before merging.
 *
 * Usage:
 *   npx tsx scripts/consolidate-abbreviation-dupes.ts --dry-run   # Preview
 *   npx tsx scripts/consolidate-abbreviation-dupes.ts              # Apply
 */

import { execSync } from "child_process";
import { writeFileSync } from "node:fs";

const DRY_RUN = process.argv.includes("--dry-run");
const CONTAINER = "supabase_db_Menjometre";

/** Slug prefix → expanded prefix. Order matters (longer prefixes first). */
const PREFIX_EXPANSIONS: [string, string][] = [
  ["AJUNT-", "AJUNTAMENT-"],
  ["AJ-", "AJUNTAMENT-"],
  ["DIPUT-", "DIPUTACIO-"],
  ["FUND-PRIV-", "FUNDACIO-PRIVADA-"],
  ["FUND-", "FUNDACIO-"],
  ["ASSOC-", "ASSOCIACIO-"],
  ["UNIV-", "UNIVERSITAT-"],
  ["INST-", "INSTITUT-"],
  ["HOSP-", "HOSPITAL-"],
  ["CONS-", "CONSORCI-"],
];

function runSQL(sql: string): string {
  const escaped = sql.replace(/'/g, "'\\''");
  try {
    return execSync(
      `docker exec ${CONTAINER} psql -U postgres -d postgres -t -c '${escaped}'`,
      { encoding: "utf-8", maxBuffer: 50 * 1024 * 1024 }
    ).trim();
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`SQL error: ${msg}`);
    throw err;
  }
}

function runSQLTransaction(statements: string[]): string {
  const sql = ["BEGIN;", ...statements, "COMMIT;"].join("\n");
  const tmpFile = "/tmp/consolidate_abbrev.sql";
  writeFileSync(tmpFile, sql);
  try {
    return execSync(
      `docker exec -i ${CONTAINER} psql -v ON_ERROR_STOP=1 -U postgres -d postgres < ${tmpFile}`,
      { encoding: "utf-8", maxBuffer: 50 * 1024 * 1024 }
    ).trim();
  } catch {
    console.error("Transaction failed — rolled back.");
    throw new Error("Transaction failed");
  }
}

interface DupePair {
  old_id: string;
  old_slug: string;
  old_cif: string | null;
  old_grants: number;
  canon_id: string;
  canon_slug: string;
  canon_cif: string | null;
  canon_grants: number;
}

function expandSlug(slug: string): string | null {
  for (const [abbrev, full] of PREFIX_EXPANSIONS) {
    if (slug.startsWith(abbrev)) {
      return full + slug.slice(abbrev.length);
    }
  }
  return null;
}

async function main() {
  console.log(`\n=== Consolidate Abbreviation Duplicates ${DRY_RUN ? "(DRY RUN)" : ""} ===\n`);

  // Step 1: Find entities whose slug has an abbreviated prefix
  const likeConditions = PREFIX_EXPANSIONS
    .map(([abbrev]) => `slug LIKE '${abbrev}%'`)
    .join(" OR ");

  const rawEntities = runSQL(
    `SELECT id, slug, cif, total_grants FROM entities WHERE ${likeConditions} ORDER BY slug;`
  );

  if (!rawEntities) {
    console.log("No abbreviated entities found.");
    return;
  }

  const entityLines = rawEntities.split("\n").filter((l) => l.includes("|"));

  console.log(`Found ${entityLines.length} entities with abbreviated slugs.\n`);

  // Step 2: For each, expand the slug prefix and check if a canonical entity exists
  const pairs: DupePair[] = [];
  let skippedCifMismatch = 0;
  let skippedNoCanonical = 0;

  for (const line of entityLines) {
    const parts = line.split("|").map((s) => s.trim());
    const [id, slug, cif, grantsStr] = parts;
    if (!id || !slug) continue;

    const expandedSlug = expandSlug(slug);
    if (!expandedSlug || expandedSlug === slug) continue;

    // Look for the canonical entity
    const canonResult = runSQL(
      `SELECT id, slug, cif, total_grants FROM entities WHERE slug = '${expandedSlug}' LIMIT 1;`
    );

    if (!canonResult || !canonResult.includes("|")) {
      skippedNoCanonical++;
      continue;
    }

    const canonParts = canonResult.split("|").map((s) => s.trim());
    const [canonId, canonSlug, canonCif, canonGrantsStr] = canonParts;

    // Safety: if both have CIFs and they differ, skip (different entities)
    const oldCif = cif && cif !== "" ? cif : null;
    const canCif = canonCif && canonCif !== "" ? canonCif : null;
    if (oldCif && canCif && oldCif !== canCif) {
      skippedCifMismatch++;
      console.log(`  SKIP (CIF mismatch): ${slug} [${oldCif}] vs ${canonSlug} [${canCif}]`);
      continue;
    }

    pairs.push({
      old_id: id,
      old_slug: slug,
      old_cif: oldCif,
      old_grants: parseInt(grantsStr) || 0,
      canon_id: canonId,
      canon_slug: canonSlug,
      canon_cif: canCif,
      canon_grants: parseInt(canonGrantsStr) || 0,
    });
  }

  console.log(`\nResults:`);
  console.log(`  ${pairs.length} pairs to merge`);
  console.log(`  ${skippedNoCanonical} abbreviated entities with no canonical match`);
  console.log(`  ${skippedCifMismatch} skipped due to CIF mismatch`);

  if (pairs.length === 0) {
    console.log("Nothing to merge.");
    return;
  }

  console.log(`\nPairs to merge:\n`);
  for (const p of pairs) {
    console.log(
      `  ${p.old_slug} (${p.old_grants} grants) → ${p.canon_slug} (${p.canon_grants} grants)`
    );
  }

  if (DRY_RUN) {
    console.log(`\n[DRY RUN] No changes made. Total: ${pairs.length} merges.`);
    return;
  }

  // Step 3: Merge each pair in a single transaction
  console.log("\nMerging...\n");

  const statements: string[] = [];

  for (const p of pairs) {
    const oldId = p.old_id;
    const canonId = p.canon_id;
    const escapedOldSlug = p.old_slug.replace(/'/g, "''");

    // Reassign grants
    statements.push(
      `UPDATE grants SET entity_id = '${canonId}' WHERE entity_id = '${oldId}';`
    );

    // Reassign contracts
    statements.push(
      `UPDATE contracts SET entity_id = '${canonId}' WHERE entity_id = '${oldId}';`
    );

    // Delete old yearly stats (will be recalculated by aggregation)
    statements.push(
      `DELETE FROM entity_yearly_stats WHERE entity_id = '${oldId}';`
    );

    // Reassign entity_connections (both directions)
    statements.push(
      `UPDATE entity_connections SET entity_id = '${canonId}' WHERE entity_id = '${oldId}';`
    );
    statements.push(
      `UPDATE entity_connections SET related_entity_id = '${canonId}' WHERE related_entity_id = '${oldId}';`
    );

    // Add old slug to canonical's slug_aliases
    statements.push(
      `UPDATE entities SET slug_aliases = array_append(COALESCE(slug_aliases, ARRAY[]::text[]), '${escapedOldSlug}') WHERE id = '${canonId}';`
    );

    // If canonical has no CIF but orphan does, copy it
    if (p.old_cif && !p.canon_cif) {
      statements.push(
        `UPDATE entities SET cif = '${p.old_cif}' WHERE id = '${canonId}' AND cif IS NULL;`
      );
    }

    // Delete the orphan entity
    statements.push(
      `DELETE FROM entities WHERE id = '${oldId}';`
    );
  }

  const result = runSQLTransaction(statements);
  console.log(result);
  console.log(`\nMerged ${pairs.length} duplicate pairs.`);
  console.log("Run aggregate-stats.ts and calculate-scores-sql.ts to update totals.");
}

main().catch((err) => {
  console.error("Fatal:", err.message);
  process.exit(1);
});
