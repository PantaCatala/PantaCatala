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

  // Step 1: Grant aggregation — entity totals (excluding ICF credits)
  console.log("Step 1: Aggregating grant totals per entity (excl. credits)...");
  runSQL("Update entity grant totals", `
    WITH agg AS (
      SELECT entity_id,
        SUM(amount) AS total_amount,
        COUNT(*) AS total_grants,
        MIN(grant_year) FILTER (WHERE grant_year IS NOT NULL) AS first_grant_year,
        MAX(grant_year) FILTER (WHERE grant_year IS NOT NULL) AS last_grant_year
      FROM grants
      WHERE superseded IS NOT TRUE AND is_credit IS NOT TRUE AND entity_id IS NOT NULL
      GROUP BY entity_id
    )
    UPDATE entities e SET
      total_amount = COALESCE(agg.total_amount, 0),
      total_grants = COALESCE(agg.total_grants, 0),
      first_grant_year = agg.first_grant_year,
      last_grant_year = agg.last_grant_year,
      updated_at = NOW()
    FROM agg WHERE e.id = agg.entity_id;
  `);

  runSQL("Zero out entities with no grants", `
    UPDATE entities SET total_amount = 0, total_grants = 0,
      first_grant_year = NULL, last_grant_year = NULL
    WHERE id NOT IN (
      SELECT DISTINCT entity_id FROM grants
      WHERE superseded IS NOT TRUE AND is_credit IS NOT TRUE AND entity_id IS NOT NULL
    ) AND total_grants > 0;
  `);

  // Step 1b: Credit aggregation — separate totals
  console.log("\nStep 1b: Aggregating credit totals per entity...");
  runSQL("Update entity credit totals", `
    WITH credit_agg AS (
      SELECT entity_id,
        SUM(amount) AS total_credit_amount,
        COUNT(*) AS total_credits
      FROM grants
      WHERE is_credit = true AND superseded IS NOT TRUE AND entity_id IS NOT NULL
      GROUP BY entity_id
    )
    UPDATE entities e SET
      total_credit_amount = COALESCE(ca.total_credit_amount, 0),
      total_credits = COALESCE(ca.total_credits, 0),
      updated_at = NOW()
    FROM credit_agg ca WHERE e.id = ca.entity_id;
  `);

  runSQL("Zero out entities with no credits", `
    UPDATE entities SET total_credit_amount = 0, total_credits = 0
    WHERE id NOT IN (
      SELECT DISTINCT entity_id FROM grants
      WHERE is_credit = true AND superseded IS NOT TRUE AND entity_id IS NOT NULL
    ) AND total_credits > 0;
  `);

  // Step 2: Grant yearly stats
  console.log("\nStep 2: Upserting grant yearly stats...");
  runSQL("Upsert yearly grant stats", `
    INSERT INTO entity_yearly_stats (entity_id, year, total_amount, grant_count, departments, purposes)
    SELECT g.entity_id, g.grant_year, SUM(g.amount), COUNT(*),
      ARRAY_AGG(DISTINCT g.department) FILTER (WHERE g.department IS NOT NULL),
      ARRAY_AGG(DISTINCT g.purpose) FILTER (WHERE g.purpose IS NOT NULL)
    FROM grants g
    WHERE g.superseded IS NOT TRUE AND g.grant_year IS NOT NULL AND g.entity_id IS NOT NULL
    GROUP BY g.entity_id, g.grant_year
    ON CONFLICT (entity_id, year) DO UPDATE SET
      total_amount = EXCLUDED.total_amount,
      grant_count = EXCLUDED.grant_count,
      departments = EXCLUDED.departments,
      purposes = EXCLUDED.purposes;
  `);

  // Step 3: CIF backfill from contracts REMOVED
  // Contract CIFs are unreliable — some organs use their own CIF as GDPR
  // placeholder for person NIFs. Entity CIF should only come from RAISC/BDNS.
  // See: feedback_contract_cif_privacy_placeholder.md
  console.log("\nStep 3: CIF backfill from contracts SKIPPED (unreliable source).");

  // Step 4: Contract aggregation — CIF-first, slug fallback
  console.log("\nStep 4: Aggregating contract stats (CIF-first)...");

  // Reset contract fields before re-aggregating
  runSQL("Reset contract fields", `
    UPDATE entities SET total_contracts = 0, total_contract_amount = 0
    WHERE total_contracts > 0 OR total_contract_amount > 0;
  `);

  runSQL("Contract totals via entity_id", `
    WITH contract_agg AS (
      SELECT entity_id,
        SUM(amount) AS total_contract_amount,
        COUNT(*) AS total_contracts
      FROM contracts
      WHERE superseded IS NOT TRUE AND entity_id IS NOT NULL
      GROUP BY entity_id
    )
    UPDATE entities e SET
      total_contracts = ca.total_contracts,
      total_contract_amount = ca.total_contract_amount,
      updated_at = NOW()
    FROM contract_agg ca WHERE e.id = ca.entity_id;
  `);

  // Step 4b: Conveni aggregation
  console.log("\nStep 4b: Aggregating conveni stats...");
  runSQL("Reset conveni fields", `
    UPDATE entities SET total_convenis = 0, total_conveni_amount = 0
    WHERE total_convenis > 0 OR total_conveni_amount > 0;
  `);
  runSQL("Backfill conveni entity_id", `
    UPDATE convenis c SET entity_id = e.id
    FROM entities e WHERE c.entity_slug = e.slug AND c.entity_id IS NULL;
  `);
  runSQL("Conveni totals", `
    WITH conv_agg AS (
      SELECT entity_id,
        COUNT(*) AS total_convenis,
        SUM(COALESCE(amount_total, 0)) AS total_conveni_amount
      FROM convenis WHERE entity_id IS NOT NULL
      GROUP BY entity_id
    )
    UPDATE entities e SET
      total_convenis = ca.total_convenis,
      total_conveni_amount = COALESCE(ca.total_conveni_amount, 0),
      updated_at = NOW()
    FROM conv_agg ca WHERE e.id = ca.entity_id;
  `);

  // Step 4c: Budget transfer aggregation
  console.log("\nStep 4c: Aggregating budget transfers...");
  runSQL("Backfill budget_transfers entity_id", `
    UPDATE budget_transfers bt SET entity_id = e.id
    FROM entities e WHERE bt.entity_slug = e.slug AND bt.entity_id IS NULL;
  `);
  runSQL("Budget transfer totals per entity", `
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

  // Step 5: Compute total_public_funds (grants + contracts + budget transfers — convenis excluded per design decision 2026-03-22)
  console.log("\nStep 5: Computing total_public_funds (grants + contracts + budget transfers, NO convenis)...");
  runSQL("Set total_public_funds", `
    UPDATE entities SET
      total_public_funds = COALESCE(total_amount, 0) + COALESCE(total_contract_amount, 0) + COALESCE(total_budget_transfers, 0),
      updated_at = NOW()
    WHERE total_amount > 0 OR total_contract_amount > 0 OR total_budget_transfers > 0;
  `);
  runSQL("Zero total_public_funds for zero entities", `
    UPDATE entities SET total_public_funds = 0
    WHERE total_public_funds != 0 AND total_amount = 0 AND total_contract_amount = 0 AND total_budget_transfers = 0;
  `);

  // Step 6: Yearly contract stats — CIF-first
  console.log("\nStep 6: Upserting yearly contract stats...");
  runSQL("Insert contract-only yearly rows", `
    WITH yearly_contracts AS (
      SELECT c.entity_id, c.contract_year AS year,
        SUM(c.amount) AS amount, COUNT(*) AS cnt
      FROM contracts c
      WHERE c.superseded IS NOT TRUE AND c.contract_year IS NOT NULL AND c.entity_id IS NOT NULL
      GROUP BY c.entity_id, c.contract_year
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
      SELECT c.entity_id, c.contract_year AS year,
        SUM(c.amount) AS amount, COUNT(*) AS cnt
      FROM contracts c
      WHERE c.superseded IS NOT TRUE AND c.contract_year IS NOT NULL AND c.entity_id IS NOT NULL
      GROUP BY c.entity_id, c.contract_year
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
      SELECT DISTINCT ON (c.entity_id) c.entity_id, c.organ, COUNT(*) AS cnt
      FROM contracts c
      WHERE c.superseded IS NOT TRUE AND c.organ IS NOT NULL AND c.entity_id IS NOT NULL
      GROUP BY c.entity_id, c.organ
      ORDER BY c.entity_id, cnt DESC
    ) sub
    WHERE e.id = sub.entity_id;
  `);

  runSQL("Primary contract type", `
    UPDATE entities e SET primary_contract_type = sub.contract_type
    FROM (
      SELECT DISTINCT ON (c.entity_id) c.entity_id, c.contract_type, COUNT(*) AS cnt
      FROM contracts c
      WHERE c.superseded IS NOT TRUE AND c.contract_type IS NOT NULL AND c.entity_id IS NOT NULL
      GROUP BY c.entity_id, c.contract_type
      ORDER BY c.entity_id, cnt DESC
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
    "contract_yearly_stats_mv",
  ];
  for (const mv of matviews) {
    runSQL(`Refresh ${mv}`, `REFRESH MATERIALIZED VIEW CONCURRENTLY ${mv};`);
  }

  const totalSec = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`\n=== Aggregation Complete in ${totalSec}s ===`);
}

main();
