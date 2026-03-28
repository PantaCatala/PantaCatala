/**
 * Ghost Entity Cleanup Script
 *
 * Three-phase cleanup:
 *   Phase 1: Delete pure orphan entities (no grants, no contracts, no FKs, no redirects)
 *   Phase 2: Propagate CIF from grants.cif → entities.cif where missing
 *   Phase 3: Merge UTE duplicate entities (same contract, different slug normalization)
 *
 * Usage:
 *   npx tsx scripts/cleanup-ghost-entities.ts --dry-run   # Preview only
 *   npx tsx scripts/cleanup-ghost-entities.ts              # Apply changes
 *
 * Always run against LOCAL DB only. Never touches production.
 */

import { execSync } from "child_process";
import { writeFileSync, unlinkSync } from "node:fs";

const DRY_RUN = process.argv.includes("--dry-run");
const CONTAINER = "supabase_db_Menjometre";

function psql(sql: string, raw = false): string {
  const tmpFile = `/tmp/cleanup_ghost_${Date.now()}.sql`;
  writeFileSync(tmpFile, sql);
  try {
    const flags = raw ? "-t -A -F '|'" : "";
    return execSync(
      `docker exec -i ${CONTAINER} psql ${flags} -v ON_ERROR_STOP=1 -U postgres -d postgres < ${tmpFile}`,
      { encoding: "utf-8", maxBuffer: 100 * 1024 * 1024 }
    ).trim();
  } finally {
    try { unlinkSync(tmpFile); } catch { /* ignore */ }
  }
}

function psqlRaw(sql: string): string {
  return psql(sql, true);
}

function parseCount(result: string): number {
  // Handle both raw (just number) and formatted output
  const cleaned = result.replace(/[^0-9\n|]/g, "").split("\n")[0].split("|")[0];
  return parseInt(cleaned, 10) || 0;
}

// ============================================================
// Pre-flight snapshot
// ============================================================

function snapshot(label: string) {
  console.log(`\n--- ${label} ---`);
  const result = psql(`
    SELECT
      (SELECT COUNT(*) FROM entities) AS total_entities,
      (SELECT COUNT(*) FROM entities WHERE cif IS NOT NULL) AS with_cif,
      (SELECT COUNT(*) FROM entities WHERE total_grants = 0 AND total_contracts = 0
        AND total_amount = 0 AND total_contract_amount = 0) AS ghost_entities,
      (SELECT COUNT(*) FROM grants WHERE superseded IS NOT TRUE) AS active_grants,
      (SELECT COALESCE(SUM(amount), 0)::BIGINT FROM grants WHERE superseded IS NOT TRUE) AS total_grant_eur,
      (SELECT COUNT(*) FROM contracts WHERE superseded IS NOT TRUE) AS active_contracts,
      (SELECT COALESCE(SUM(amount), 0)::BIGINT FROM contracts WHERE superseded IS NOT TRUE) AS total_contract_eur;
  `);
  console.log(result);
}

// ============================================================
// Phase 1: Delete pure orphan entities
// ============================================================

function phase1_dryRun() {
  console.log("\n========================================");
  console.log("PHASE 1: Delete Pure Orphan Entities");
  console.log("========================================\n");

  // Count pure orphans: no grants, no contracts, no FKs, no redirects
  const count = psqlRaw(`
    SELECT COUNT(*) FROM entities e
    WHERE e.total_grants = 0 AND e.total_contracts = 0
      AND e.total_amount = 0 AND e.total_contract_amount = 0
      AND NOT EXISTS (SELECT 1 FROM grants g WHERE g.entity_id = e.id)
      AND NOT EXISTS (SELECT 1 FROM contracts c WHERE c.entity_id = e.id)
      AND NOT EXISTS (SELECT 1 FROM slug_redirects sr WHERE sr.old_slug = e.slug)
      AND NOT EXISTS (SELECT 1 FROM borme_companies bc WHERE bc.matched_entity_id = e.id)
      AND NOT EXISTS (SELECT 1 FROM convenis cv WHERE cv.entity_id = e.id)
      AND NOT EXISTS (SELECT 1 FROM entity_financials_yearly ef WHERE ef.entity_id = e.id)
      AND NOT EXISTS (SELECT 1 FROM executive_compensations ec WHERE ec.entity_id = e.id)
      AND NOT EXISTS (SELECT 1 FROM person_entity_roles per WHERE per.entity_id = e.id)
      AND NOT EXISTS (SELECT 1 FROM political_conflicts pc WHERE pc.entity_id = e.id)
      AND NOT EXISTS (SELECT 1 FROM party_scores ps WHERE ps.entity_id = e.id);
  `);
  console.log(`Pure orphan entities to delete: ${count}`);

  // Breakdown: anonymized vs UTE vs normal
  const breakdown = psql(`
    SELECT
      CASE
        WHEN e.is_anonymized = true OR e.slug LIKE 'ANON-%' THEN 'anonymized'
        WHEN e.name LIKE '%||%' THEN 'UTE'
        ELSE 'normal'
      END AS category,
      COUNT(*) AS cnt
    FROM entities e
    WHERE e.total_grants = 0 AND e.total_contracts = 0
      AND e.total_amount = 0 AND e.total_contract_amount = 0
      AND NOT EXISTS (SELECT 1 FROM grants g WHERE g.entity_id = e.id)
      AND NOT EXISTS (SELECT 1 FROM contracts c WHERE c.entity_id = e.id)
      AND NOT EXISTS (SELECT 1 FROM slug_redirects sr WHERE sr.old_slug = e.slug)
      AND NOT EXISTS (SELECT 1 FROM borme_companies bc WHERE bc.matched_entity_id = e.id)
      AND NOT EXISTS (SELECT 1 FROM convenis cv WHERE cv.entity_id = e.id)
      AND NOT EXISTS (SELECT 1 FROM entity_financials_yearly ef WHERE ef.entity_id = e.id)
      AND NOT EXISTS (SELECT 1 FROM executive_compensations ec WHERE ec.entity_id = e.id)
      AND NOT EXISTS (SELECT 1 FROM person_entity_roles per WHERE per.entity_id = e.id)
      AND NOT EXISTS (SELECT 1 FROM political_conflicts pc WHERE pc.entity_id = e.id)
      AND NOT EXISTS (SELECT 1 FROM party_scores ps WHERE ps.entity_id = e.id)
    GROUP BY 1 ORDER BY 2 DESC;
  `);
  console.log("\nBreakdown:");
  console.log(breakdown);

  // Sample 10
  const sample = psql(`
    SELECT slug, cif, name
    FROM entities e
    WHERE e.total_grants = 0 AND e.total_contracts = 0
      AND e.total_amount = 0 AND e.total_contract_amount = 0
      AND NOT EXISTS (SELECT 1 FROM grants g WHERE g.entity_id = e.id)
      AND NOT EXISTS (SELECT 1 FROM contracts c WHERE c.entity_id = e.id)
      AND NOT EXISTS (SELECT 1 FROM slug_redirects sr WHERE sr.old_slug = e.slug)
      AND NOT EXISTS (SELECT 1 FROM borme_companies bc WHERE bc.matched_entity_id = e.id)
      AND NOT EXISTS (SELECT 1 FROM convenis cv WHERE cv.entity_id = e.id)
      AND NOT EXISTS (SELECT 1 FROM entity_financials_yearly ef WHERE ef.entity_id = e.id)
      AND NOT EXISTS (SELECT 1 FROM executive_compensations ec WHERE ec.entity_id = e.id)
      AND NOT EXISTS (SELECT 1 FROM person_entity_roles per WHERE per.entity_id = e.id)
      AND NOT EXISTS (SELECT 1 FROM political_conflicts pc WHERE pc.entity_id = e.id)
      AND NOT EXISTS (SELECT 1 FROM party_scores ps WHERE ps.entity_id = e.id)
    ORDER BY random() LIMIT 10;
  `);
  console.log("\nSample (10 random):");
  console.log(sample);
}

function phase1_apply() {
  console.log("\n========================================");
  console.log("PHASE 1: Deleting Pure Orphan Entities");
  console.log("========================================\n");

  // Delete in batches of 50K to avoid lock contention
  let totalDeleted = 0;
  let batchNum = 0;

  while (true) {
    batchNum++;
    const deleted = psqlRaw(`
      WITH to_delete AS (
        SELECT e.id FROM entities e
        WHERE e.total_grants = 0 AND e.total_contracts = 0
          AND e.total_amount = 0 AND e.total_contract_amount = 0
          AND NOT EXISTS (SELECT 1 FROM grants g WHERE g.entity_id = e.id)
          AND NOT EXISTS (SELECT 1 FROM contracts c WHERE c.entity_id = e.id)
          AND NOT EXISTS (SELECT 1 FROM slug_redirects sr WHERE sr.old_slug = e.slug)
          AND NOT EXISTS (SELECT 1 FROM borme_companies bc WHERE bc.matched_entity_id = e.id)
          AND NOT EXISTS (SELECT 1 FROM convenis cv WHERE cv.entity_id = e.id)
          AND NOT EXISTS (SELECT 1 FROM entity_financials_yearly ef WHERE ef.entity_id = e.id)
          AND NOT EXISTS (SELECT 1 FROM executive_compensations ec WHERE ec.entity_id = e.id)
          AND NOT EXISTS (SELECT 1 FROM person_entity_roles per WHERE per.entity_id = e.id)
          AND NOT EXISTS (SELECT 1 FROM political_conflicts pc WHERE pc.entity_id = e.id)
          AND NOT EXISTS (SELECT 1 FROM party_scores ps WHERE ps.entity_id = e.id)
        LIMIT 50000
      )
      DELETE FROM entities WHERE id IN (SELECT id FROM to_delete);
      SELECT COUNT(*) FROM (SELECT 1) dummy;
    `);

    // Parse DELETE count from output: "DELETE 50000\n1"
    const match = deleted.match(/DELETE\s+(\d+)/);
    const batchDeleted = match ? parseInt(match[1], 10) : 0;

    if (batchDeleted === 0) break;

    totalDeleted += batchDeleted;
    console.log(`  Batch ${batchNum}: deleted ${batchDeleted} (total: ${totalDeleted})`);
  }

  console.log(`\nPhase 1 complete: ${totalDeleted} orphan entities deleted`);
  return totalDeleted;
}

// ============================================================
// Phase 2: Propagate CIF from grants to entities
// ============================================================

function phase2_dryRun() {
  console.log("\n========================================");
  console.log("PHASE 2: Propagate CIF from Grants");
  console.log("========================================\n");

  const count = psqlRaw(`
    SELECT COUNT(DISTINCT e.id)
    FROM entities e
    JOIN grants g ON g.entity_id = e.id
    WHERE e.cif IS NULL
      AND g.cif IS NOT NULL AND g.cif != ''
      AND g.source_dataset = 'raisc_concessions'
      AND g.superseded IS NOT TRUE;
  `);
  console.log(`Entities that can receive CIF from their grants: ${count}`);

  // Check for conflicts: entity has grants with DIFFERENT CIFs
  const multiCif = psqlRaw(`
    SELECT COUNT(*) FROM (
      SELECT e.id, COUNT(DISTINCT g.cif) AS cif_count
      FROM entities e
      JOIN grants g ON g.entity_id = e.id
      WHERE e.cif IS NULL AND g.cif IS NOT NULL AND g.cif != ''
        AND g.source_dataset = 'raisc_concessions' AND g.superseded IS NOT TRUE
      GROUP BY e.id
      HAVING COUNT(DISTINCT g.cif) > 1
    ) sub;
  `);
  console.log(`Entities with multiple CIFs (will use majority): ${multiCif}`);

  // Sample
  const sample = psql(`
    SELECT e.slug, g.cif AS grant_cif, COUNT(*) AS grant_count
    FROM entities e
    JOIN grants g ON g.entity_id = e.id
    WHERE e.cif IS NULL AND g.cif IS NOT NULL AND g.cif != ''
      AND g.source_dataset = 'raisc_concessions' AND g.superseded IS NOT TRUE
    GROUP BY e.slug, g.cif
    ORDER BY COUNT(*) DESC
    LIMIT 15;
  `);
  console.log("\nTop 15 entities to receive CIF:");
  console.log(sample);
}

function phase2_apply() {
  console.log("\n========================================");
  console.log("PHASE 2: Propagating CIF from Grants");
  console.log("========================================\n");

  const result = psql(`
    -- Pick the most frequent CIF per entity (majority vote)
    WITH cif_votes AS (
      SELECT e.id, g.cif, COUNT(*) AS vote_count,
        ROW_NUMBER() OVER (PARTITION BY e.id ORDER BY COUNT(*) DESC, g.cif ASC) AS rn
      FROM entities e
      JOIN grants g ON g.entity_id = e.id
      WHERE e.cif IS NULL
        AND g.cif IS NOT NULL AND g.cif != ''
        AND g.source_dataset = 'raisc_concessions'
        AND g.superseded IS NOT TRUE
      GROUP BY e.id, g.cif
    )
    UPDATE entities e
    SET cif = cv.cif, updated_at = NOW()
    FROM cif_votes cv
    WHERE e.id = cv.id AND cv.rn = 1
      AND NOT EXISTS (SELECT 1 FROM entities e2 WHERE e2.cif = cv.cif AND e2.id != e.id);
  `);
  console.log(result);

  // Count how many were updated
  const propagated = psqlRaw(`
    SELECT COUNT(*) FROM entities WHERE cif IS NOT NULL AND updated_at > NOW() - INTERVAL '2 minutes';
  `);
  console.log(`Phase 2 complete: CIF propagated to ${propagated} entities`);
}

// ============================================================
// Phase 3: Merge UTE duplicates
// ============================================================

function phase3_dryRun() {
  console.log("\n========================================");
  console.log("PHASE 3: Merge UTE Duplicates");
  console.log("========================================\n");

  // Find UTE contracts that appear on multiple entity IDs
  const uteDupes = psql(`
    SELECT c.codi_expedient,
           COUNT(DISTINCT c.entity_id) AS entity_count,
           SUM(c.amount)::BIGINT AS total_amount_duplicated,
           string_agg(DISTINCT LEFT(e.slug, 60), ' | ') AS slugs
    FROM contracts c
    JOIN entities e ON c.entity_id = e.id
    WHERE e.name LIKE '%||%'
      AND c.codi_expedient IS NOT NULL
      AND c.superseded IS NOT TRUE
    GROUP BY c.codi_expedient
    HAVING COUNT(DISTINCT c.entity_id) > 1
    ORDER BY SUM(c.amount) DESC NULLS LAST
    LIMIT 20;
  `);
  console.log("Top 20 UTE duplicate contracts (same expedient, different entities):");
  console.log(uteDupes);

  const totalUteDupes = psqlRaw(`
    SELECT COUNT(*) FROM (
      SELECT c.codi_expedient
      FROM contracts c
      JOIN entities e ON c.entity_id = e.id
      WHERE e.name LIKE '%||%'
        AND c.codi_expedient IS NOT NULL
        AND c.superseded IS NOT TRUE
      GROUP BY c.codi_expedient
      HAVING COUNT(DISTINCT c.entity_id) > 1
    ) sub;
  `);
  console.log(`\nTotal UTE contracts with duplicates: ${totalUteDupes}`);

  // Amount being double-counted
  const doubleCounted = psql(`
    WITH ute_dupes AS (
      SELECT c.codi_expedient, c.entity_id, c.amount,
        ROW_NUMBER() OVER (PARTITION BY c.codi_expedient ORDER BY c.id) AS rn
      FROM contracts c
      JOIN entities e ON c.entity_id = e.id
      WHERE e.name LIKE '%||%'
        AND c.codi_expedient IS NOT NULL
        AND c.superseded IS NOT TRUE
      AND c.codi_expedient IN (
        SELECT codi_expedient FROM contracts c2
        JOIN entities e2 ON c2.entity_id = e2.id
        WHERE e2.name LIKE '%||%' AND c2.superseded IS NOT TRUE
        GROUP BY codi_expedient HAVING COUNT(DISTINCT entity_id) > 1
      )
    )
    SELECT
      COUNT(*) FILTER (WHERE rn > 1) AS duplicate_rows,
      COALESCE(SUM(amount) FILTER (WHERE rn > 1), 0)::BIGINT AS duplicate_amount_eur
    FROM ute_dupes;
  `);
  console.log("\nAmount being double-counted by UTE dupes:");
  console.log(doubleCounted);
}

function phase3_apply() {
  console.log("\n========================================");
  console.log("PHASE 3: Merging UTE Duplicates");
  console.log("========================================\n");

  // Strategy: for each duplicated UTE contract (same codi_expedient),
  // keep the entity with the shortest slug (cleanest normalization),
  // supersede duplicate contract rows, merge other entity's contracts.
  const result = psql(`
    BEGIN;

    -- Identify UTE duplicate groups: same contract on multiple UTE entities
    CREATE TEMP TABLE ute_dupe_groups AS
    WITH ute_duped AS (
      SELECT c.codi_expedient,
        array_agg(DISTINCT c.entity_id ORDER BY c.entity_id) AS entity_ids
      FROM contracts c
      JOIN entities e ON c.entity_id = e.id
      WHERE e.name LIKE '%||%'
        AND c.codi_expedient IS NOT NULL
        AND c.superseded IS NOT TRUE
      GROUP BY c.codi_expedient
      HAVING COUNT(DISTINCT c.entity_id) > 1
    )
    SELECT codi_expedient, entity_ids FROM ute_duped;

    -- For each group, pick canonical (shortest slug = cleanest normalization)
    CREATE TEMP TABLE ute_merge_map AS
    SELECT DISTINCT
      unnest(dg.entity_ids) AS old_id,
      canonical.id AS canonical_id,
      canonical.slug AS canonical_slug
    FROM ute_dupe_groups dg
    CROSS JOIN LATERAL (
      SELECT e.id, e.slug
      FROM entities e
      WHERE e.id = ANY(dg.entity_ids)
      ORDER BY LENGTH(e.slug) ASC, e.total_contracts DESC, e.id ASC
      LIMIT 1
    ) canonical
    WHERE unnest(dg.entity_ids) != canonical.id;

    -- Log merges
    INSERT INTO entity_merge_log (old_entity_id, old_slug, canonical_id, canonical_slug, cif, merge_type)
    SELECT um.old_id, e.slug, um.canonical_id, um.canonical_slug, e.cif, 'ute_dedup'
    FROM ute_merge_map um
    JOIN entities e ON e.id = um.old_id;

    -- Supersede duplicate contract rows
    WITH ranked AS (
      SELECT c.id,
        ROW_NUMBER() OVER (
          PARTITION BY c.codi_expedient, COALESCE(c.lot_number, '')
          ORDER BY
            CASE WHEN c.entity_id NOT IN (SELECT old_id FROM ute_merge_map) THEN 0 ELSE 1 END,
            c.id
        ) AS rn
      FROM contracts c
      WHERE c.codi_expedient IN (SELECT codi_expedient FROM ute_dupe_groups)
        AND c.superseded IS NOT TRUE
    )
    UPDATE contracts SET superseded = TRUE
    WHERE id IN (SELECT id FROM ranked WHERE rn > 1);

    -- Reassign remaining contracts from old to canonical
    UPDATE contracts c SET
      entity_id = um.canonical_id,
      entity_slug = um.canonical_slug
    FROM ute_merge_map um
    WHERE c.entity_id = um.old_id
      AND c.superseded IS NOT TRUE;

    -- Also update superseded ones to avoid FK issues
    UPDATE contracts c SET entity_id = um.canonical_id
    FROM ute_merge_map um
    WHERE c.entity_id = um.old_id;

    -- Create slug redirects
    INSERT INTO slug_redirects (old_slug, cif)
    SELECT DISTINCT e.slug, e.cif
    FROM ute_merge_map um
    JOIN entities e ON e.id = um.old_id
    ON CONFLICT (old_slug) DO NOTHING;

    -- Reassign any other FKs
    UPDATE borme_companies SET matched_entity_id = um.canonical_id, matched_entity_slug = um.canonical_slug
    FROM ute_merge_map um WHERE borme_companies.matched_entity_id = um.old_id;

    UPDATE convenis SET entity_id = um.canonical_id
    FROM ute_merge_map um WHERE convenis.entity_id = um.old_id;

    DELETE FROM entity_connections WHERE entity_id IN (SELECT old_id FROM ute_merge_map);
    DELETE FROM entity_connections WHERE related_entity_id IN (SELECT old_id FROM ute_merge_map);
    DELETE FROM entity_yearly_stats WHERE entity_id IN (SELECT old_id FROM ute_merge_map);

    UPDATE entity_financials_yearly SET entity_id = um.canonical_id
    FROM ute_merge_map um WHERE entity_financials_yearly.entity_id = um.old_id;

    UPDATE executive_compensations SET entity_id = um.canonical_id
    FROM ute_merge_map um WHERE executive_compensations.entity_id = um.old_id;

    UPDATE person_entity_roles SET entity_id = um.canonical_id
    FROM ute_merge_map um WHERE person_entity_roles.entity_id = um.old_id;

    -- Delete merged UTE entities (only if truly no remaining FKs)
    DELETE FROM entities WHERE id IN (
      SELECT old_id FROM ute_merge_map
      WHERE NOT EXISTS (SELECT 1 FROM grants g WHERE g.entity_id = old_id)
        AND NOT EXISTS (SELECT 1 FROM contracts c WHERE c.entity_id = old_id)
        AND NOT EXISTS (SELECT 1 FROM borme_companies bc WHERE bc.matched_entity_id = old_id)
        AND NOT EXISTS (SELECT 1 FROM convenis cv WHERE cv.entity_id = old_id)
    );

    COMMIT;
  `);
  console.log(result);
  console.log("Phase 3 complete: UTE duplicates merged");
}

// ============================================================
// Main
// ============================================================

async function main() {
  console.log(`\n=== Ghost Entity Cleanup ${DRY_RUN ? "(DRY RUN)" : "(LIVE)"} ===`);

  // Verify local DB is running
  try {
    psqlRaw("SELECT 1;");
  } catch {
    console.error("ERROR: Local DB not running. Start Docker first.");
    process.exit(1);
  }

  snapshot("BEFORE cleanup");

  if (DRY_RUN) {
    phase1_dryRun();
    phase2_dryRun();
    phase3_dryRun();
    console.log("\n=== DRY RUN COMPLETE — No changes made ===");
    console.log("Run without --dry-run to apply changes.");
    return;
  }

  // LIVE mode
  const phase1Count = phase1_apply();
  phase2_apply();
  phase3_apply();

  snapshot("AFTER cleanup");

  console.log("\n=== Post-cleanup tasks ===");
  console.log("Run these commands next:");
  console.log("  npx tsx scripts/aggregate-stats.ts");
  console.log("  npx tsx scripts/calculate-scores-sql.ts");
  console.log(`  docker exec ${CONTAINER} psql -U postgres -c "VACUUM ANALYZE entities, grants, contracts;"`);
}

main().catch((err) => {
  console.error("\nERROR:", err.message);
  process.exit(1);
});
