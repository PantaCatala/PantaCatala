/**
 * Merge CIF-less orphan entities into their CIF canonical entity.
 *
 * Finds entities without CIF whose slug is a corporate-suffix variant
 * (e.g., "EMPRESA-S-A" vs "EMPRESA-SA") of a CIF entity, then:
 * 1. Reassigns all grants from the orphan to the canonical entity
 * 2. Reassigns all contracts from the orphan to the canonical entity
 * 3. Deletes the orphan entity
 *
 * Usage: npx tsx scripts/merge-slug-orphans.ts [--dry-run]
 */

import { execSync } from "child_process";

const DB = "supabase_db_Menjometre";
const isDryRun = process.argv.includes("--dry-run");

function runSQL(sql: string): string {
  try {
    const result = execSync(
      `docker exec -i ${DB} psql -U postgres -t -A`,
      { input: sql, stdio: ["pipe", "pipe", "pipe"], maxBuffer: 50 * 1024 * 1024 }
    );
    return result.toString().trim();
  } catch (e: any) {
    const stderr = e.stderr?.toString().trim() || "";
    if (stderr && !stderr.includes("NOTICE")) {
      console.error(`  SQL error: ${stderr.substring(0, 300)}`);
    }
    return e.stdout?.toString().trim() || "";
  }
}

function main() {
  console.log(`=== Merge Slug Orphans ${isDryRun ? "(DRY RUN)" : ""} ===\n`);

  // Find orphan entities: no CIF, but a CIF entity exists with the same
  // slug after normalizing corporate suffixes (S-A→SA, S-L→SL, etc.)
  console.log("Step 1: Finding orphan entities...");

  const orphanQuery = `
    SELECT
      o.id AS orphan_id,
      o.slug AS orphan_slug,
      o.total_grants AS orphan_grants,
      o.total_amount AS orphan_amount,
      c.id AS canonical_id,
      c.slug AS canonical_slug,
      c.cif AS canonical_cif
    FROM entities o
    JOIN entities c ON c.cif IS NOT NULL
      AND c.slug = REGEXP_REPLACE(
        REGEXP_REPLACE(
          REGEXP_REPLACE(
            REGEXP_REPLACE(
              REGEXP_REPLACE(
                REGEXP_REPLACE(
                  REGEXP_REPLACE(o.slug,
                    '-S-A-U-', '-SAU-', 'g'),
                  '-S-A$', '-SA', 'g'),
                '-S-L-U-', '-SLU-', 'g'),
              '-S-L$', '-SL', 'g'),
            '-S-C-C-L$', '-SCCL', 'g'),
          '-S-C-P$', '-SCP', 'g'),
        '-S-C$', '-SC', 'g')
    WHERE o.cif IS NULL
      AND o.slug != c.slug
    ORDER BY o.total_amount DESC NULLS LAST;
  `;

  const orphanResult = runSQL(orphanQuery);
  if (!orphanResult) {
    console.log("No orphan entities found.");
    return;
  }

  const orphans = orphanResult.split("\n").map(line => {
    const [orphan_id, orphan_slug, orphan_grants, orphan_amount, canonical_id, canonical_slug, canonical_cif] = line.split("|");
    return { orphan_id, orphan_slug, orphan_grants: parseInt(orphan_grants) || 0, orphan_amount: parseFloat(orphan_amount) || 0, canonical_id, canonical_slug, canonical_cif };
  });

  console.log(`Found ${orphans.length} orphan entities to merge`);

  // Show top 10
  console.log("\nTop orphans by amount:");
  for (const o of orphans.slice(0, 10)) {
    console.log(`  ${o.orphan_slug} → ${o.canonical_slug} (CIF: ${o.canonical_cif}) | ${o.orphan_grants} grants | EUR ${o.orphan_amount.toLocaleString()}`);
  }

  if (isDryRun) {
    console.log("\nDry run complete. No data modified.");
    return;
  }

  // Step 2: Reassign grants
  console.log("\nStep 2: Reassigning grants...");
  let totalGrantsMoved = 0;

  for (const o of orphans) {
    const result = runSQL(`
      UPDATE grants SET
        entity_id = '${o.canonical_id}',
        entity_slug = '${o.canonical_slug}'
      WHERE entity_id = '${o.orphan_id}';
    `);
    const match = result.match(/UPDATE (\d+)/);
    const count = match ? parseInt(match[1]) : 0;
    totalGrantsMoved += count;
  }

  console.log(`  Moved ${totalGrantsMoved} grants`);

  // Step 3: Reassign contracts
  console.log("\nStep 3: Reassigning contracts...");
  let totalContractsMoved = 0;

  for (const o of orphans) {
    const result = runSQL(`
      UPDATE contracts SET
        entity_id = '${o.canonical_id}',
        entity_slug = '${o.canonical_slug}'
      WHERE entity_id = '${o.orphan_id}';
    `);
    const match = result.match(/UPDATE (\d+)/);
    const count = match ? parseInt(match[1]) : 0;
    totalContractsMoved += count;
  }

  console.log(`  Moved ${totalContractsMoved} contracts`);

  // Step 4: Delete orphan entities
  console.log("\nStep 4: Deleting orphan entities...");

  // Delete in batches to avoid long transactions
  const orphanIds = orphans.map(o => `'${o.orphan_id}'`);
  for (let i = 0; i < orphanIds.length; i += 500) {
    const chunk = orphanIds.slice(i, i + 500);
    // Delete yearly stats first (FK constraint)
    runSQL(`DELETE FROM entity_yearly_stats WHERE entity_id IN (${chunk.join(",")});`);
    runSQL(`DELETE FROM entities WHERE id IN (${chunk.join(",")});`);
  }

  console.log(`  Deleted ${orphans.length} orphan entities`);

  // Step 5: Summary
  console.log("\n=== Summary ===");
  console.log(`Orphans merged: ${orphans.length}`);
  console.log(`Grants reassigned: ${totalGrantsMoved}`);
  console.log(`Contracts reassigned: ${totalContractsMoved}`);
  console.log("\nRun 'npx tsx scripts/aggregate-stats.ts' to update entity totals.");
  console.log("Run 'npx tsx scripts/calculate-scores-fast.ts' to recalculate scores.");
}

main();
