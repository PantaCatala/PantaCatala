/**
 * Fast entity stats aggregation — pure SQL.
 *
 * All aggregation runs server-side via psql. No PostgREST streaming.
 * Total runtime: ~30 seconds (vs 20+ minutes with PostgREST).
 *
 * Usage: npx tsx scripts/aggregate-stats.ts
 */

import { execSync } from "child_process";

const DB = "supabase_db_Menjometre";

function runSQL(label: string, sql: string) {
  const start = Date.now();
  try {
    const result = execSync(
      `docker exec -i ${DB} psql -U postgres -t -A`,
      { input: sql, stdio: ["pipe", "pipe", "pipe"], maxBuffer: 50 * 1024 * 1024 }
    );
    const ms = Date.now() - start;
    const output = result.toString().trim();
    console.log(`  ${label} (${ms}ms)${output ? " → " + output : ""}`);
    return output;
  } catch (e: any) {
    const ms = Date.now() - start;
    const stderr = e.stderr?.toString().trim().substring(0, 200) || e.message;
    console.warn(`  WARNING: ${label} failed (${ms}ms): ${stderr}`);
    return "";
  }
}

function main() {
  console.log("=== Fast Entity Stats Aggregation (pure SQL) ===\n");
  const t0 = Date.now();

  // Step 1: Grant aggregation — entity totals
  console.log("Step 1: Aggregating grant totals per entity...");
  runSQL("Update entity grant totals", `
    WITH agg AS (
      SELECT entity_slug,
        SUM(amount) AS total_amount,
        COUNT(*) AS total_grants,
        MIN(grant_year) FILTER (WHERE grant_year IS NOT NULL) AS first_grant_year,
        MAX(grant_year) FILTER (WHERE grant_year IS NOT NULL) AS last_grant_year
      FROM grants
      WHERE superseded IS NOT TRUE
      GROUP BY entity_slug
    )
    UPDATE entities e SET
      total_amount = COALESCE(agg.total_amount, 0),
      total_grants = COALESCE(agg.total_grants, 0),
      first_grant_year = agg.first_grant_year,
      last_grant_year = agg.last_grant_year,
      updated_at = NOW()
    FROM agg WHERE e.slug = agg.entity_slug;
  `);

  runSQL("Zero out entities with no grants", `
    UPDATE entities SET total_amount = 0, total_grants = 0,
      first_grant_year = NULL, last_grant_year = NULL
    WHERE slug NOT IN (
      SELECT DISTINCT entity_slug FROM grants
      WHERE superseded IS NOT TRUE AND entity_slug IS NOT NULL
    ) AND total_grants > 0;
  `);

  // Step 2: Grant yearly stats
  console.log("\nStep 2: Upserting grant yearly stats...");
  runSQL("Upsert yearly grant stats", `
    INSERT INTO entity_yearly_stats (entity_id, year, total_amount, grant_count, departments, purposes)
    SELECT e.id, g.grant_year, SUM(g.amount), COUNT(*),
      ARRAY_AGG(DISTINCT g.department) FILTER (WHERE g.department IS NOT NULL),
      ARRAY_AGG(DISTINCT g.purpose) FILTER (WHERE g.purpose IS NOT NULL)
    FROM grants g
    JOIN entities e ON e.slug = g.entity_slug
    WHERE g.superseded IS NOT TRUE AND g.grant_year IS NOT NULL
    GROUP BY e.id, g.grant_year
    ON CONFLICT (entity_id, year) DO UPDATE SET
      total_amount = EXCLUDED.total_amount,
      grant_count = EXCLUDED.grant_count,
      departments = EXCLUDED.departments,
      purposes = EXCLUDED.purposes;
  `);

  // Step 3: Backfill CIF on entities from contracts
  console.log("\nStep 3: Backfilling CIF from contracts onto entities...");
  runSQL("CIF backfill", `
    UPDATE entities e SET cif = sub.cif
    FROM (
      SELECT DISTINCT ON (entity_slug) entity_slug, cif
      FROM contracts
      WHERE cif IS NOT NULL AND cif != '' AND superseded IS NOT TRUE
      GROUP BY entity_slug, cif
      ORDER BY entity_slug, COUNT(*) DESC
    ) sub
    WHERE e.slug = sub.entity_slug
      AND (e.cif IS NULL OR e.cif = '')
      AND NOT EXISTS (SELECT 1 FROM entities e2 WHERE e2.cif = sub.cif AND e2.id != e.id);
  `);

  // Step 4: Contract aggregation — CIF-first, slug fallback
  console.log("\nStep 4: Aggregating contract stats (CIF-first)...");

  // Reset contract fields before re-aggregating
  runSQL("Reset contract fields", `
    UPDATE entities SET total_contracts = 0, total_contract_amount = 0
    WHERE total_contracts > 0 OR total_contract_amount > 0;
  `);

  runSQL("CIF-based contract totals", `
    WITH contract_agg AS (
      SELECT cif,
        SUM(COALESCE(amount_with_vat, amount)) AS total_contract_amount,
        COUNT(*) AS total_contracts
      FROM contracts
      WHERE superseded IS NOT TRUE AND cif IS NOT NULL AND cif != ''
      GROUP BY cif
    )
    UPDATE entities e SET
      total_contracts = ca.total_contracts,
      total_contract_amount = ca.total_contract_amount,
      updated_at = NOW()
    FROM contract_agg ca WHERE e.cif = ca.cif;
  `);

  runSQL("Slug-fallback contract totals", `
    WITH contract_agg_nocif AS (
      SELECT entity_slug,
        SUM(COALESCE(amount_with_vat, amount)) AS total_contract_amount,
        COUNT(*) AS total_contracts
      FROM contracts
      WHERE superseded IS NOT TRUE AND (cif IS NULL OR cif = '')
      GROUP BY entity_slug
    )
    UPDATE entities e SET
      total_contracts = COALESCE(e.total_contracts, 0) + ca.total_contracts,
      total_contract_amount = COALESCE(e.total_contract_amount, 0) + ca.total_contract_amount,
      updated_at = NOW()
    FROM contract_agg_nocif ca WHERE e.slug = ca.entity_slug AND (e.cif IS NULL OR e.cif = '');
  `);

  // Step 5: Compute total_public_funds (grants + contracts)
  console.log("\nStep 5: Computing total_public_funds...");
  runSQL("Set total_public_funds", `
    UPDATE entities SET
      total_public_funds = COALESCE(total_amount, 0) + COALESCE(total_contract_amount, 0),
      updated_at = NOW()
    WHERE total_amount > 0 OR total_contract_amount > 0;
  `);
  runSQL("Zero total_public_funds for zero entities", `
    UPDATE entities SET total_public_funds = 0
    WHERE total_public_funds != 0 AND total_amount = 0 AND total_contract_amount = 0;
  `);

  // Step 6: Yearly contract stats — CIF-first
  console.log("\nStep 6: Upserting yearly contract stats...");
  runSQL("Insert contract-only yearly rows", `
    WITH yearly_contracts AS (
      SELECT e.id AS entity_id, c.contract_year AS year,
        SUM(COALESCE(c.amount_with_vat, c.amount)) AS amount, COUNT(*) AS cnt
      FROM contracts c
      JOIN entities e ON (c.cif IS NOT NULL AND c.cif != '' AND e.cif = c.cif)
                      OR ((c.cif IS NULL OR c.cif = '') AND e.slug = c.entity_slug AND (e.cif IS NULL OR e.cif = ''))
      WHERE c.superseded IS NOT TRUE AND c.contract_year IS NOT NULL
      GROUP BY e.id, c.contract_year
    )
    INSERT INTO entity_yearly_stats (entity_id, year, total_amount, grant_count, contract_count, contract_amount, departments, purposes)
    SELECT yc.entity_id, yc.year, 0, 0, yc.cnt, yc.amount, ARRAY[]::text[], ARRAY[]::text[]
    FROM yearly_contracts yc
    WHERE NOT EXISTS (
      SELECT 1 FROM entity_yearly_stats eys WHERE eys.entity_id = yc.entity_id AND eys.year = yc.year
    )
    ON CONFLICT (entity_id, year) DO NOTHING;
  `);

  runSQL("Update yearly contract stats", `
    WITH yearly_contracts AS (
      SELECT e.id AS entity_id, c.contract_year AS year,
        SUM(COALESCE(c.amount_with_vat, c.amount)) AS amount, COUNT(*) AS cnt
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

  // Step 7: Primary organ and contract type — CIF-first
  console.log("\nStep 7: Populating primary organ and contract type...");
  runSQL("Primary organ", `
    UPDATE entities e SET primary_organ = sub.organ
    FROM (
      SELECT DISTINCT ON (e2.id) e2.id AS entity_id, c.organ, COUNT(*) AS cnt
      FROM contracts c
      JOIN entities e2 ON (c.cif IS NOT NULL AND c.cif != '' AND e2.cif = c.cif)
                       OR ((c.cif IS NULL OR c.cif = '') AND e2.slug = c.entity_slug AND (e2.cif IS NULL OR e2.cif = ''))
      WHERE c.superseded IS NOT TRUE AND c.organ IS NOT NULL
      GROUP BY e2.id, c.organ
      ORDER BY e2.id, cnt DESC
    ) sub
    WHERE e.id = sub.entity_id;
  `);

  runSQL("Primary contract type", `
    UPDATE entities e SET primary_contract_type = sub.contract_type
    FROM (
      SELECT DISTINCT ON (e2.id) e2.id AS entity_id, c.contract_type, COUNT(*) AS cnt
      FROM contracts c
      JOIN entities e2 ON (c.cif IS NOT NULL AND c.cif != '' AND e2.cif = c.cif)
                       OR ((c.cif IS NULL OR c.cif = '') AND e2.slug = c.entity_slug AND (e2.cif IS NULL OR e2.cif = ''))
      WHERE c.superseded IS NOT TRUE AND c.contract_type IS NOT NULL
      GROUP BY e2.id, c.contract_type
      ORDER BY e2.id, cnt DESC
    ) sub
    WHERE e.id = sub.entity_id;
  `);

  // Step 8: Refresh materialized views
  console.log("\nStep 8: Refreshing materialized views...");
  const matviews = [
    "homepage_stats_mv",
    "ranking_filter_options_mv",
    "yearly_category_mv",
    "entity_year_range_mv",
    "entity_dept_funding_mv",
  ];
  for (const mv of matviews) {
    runSQL(`Refresh ${mv}`, `REFRESH MATERIALIZED VIEW CONCURRENTLY ${mv};`);
  }

  const totalSec = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`\n=== Aggregation Complete in ${totalSec}s ===`);
}

main();
