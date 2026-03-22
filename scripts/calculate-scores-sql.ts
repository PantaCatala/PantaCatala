/**
 * Pure SQL score calculation v3 — runs entirely server-side via psql.
 *
 * Scoring components (weighted):
 *   1. Volume (40%):        Percentile rank of total_public_funds (grants + contracts)
 *   2. Frequency (30%):     Percentile rank of transactions_per_year (grants + contracts)
 *   3. Dominance (20%):     Percentile rank within primary purpose (grants only, finalitat_rais)
 *   4. Accountability (10%): Pre-computed (score_accountability), optional
 *
 * When accountability N/A: redistribute → Volume 44.4%, Frequency 33.3%, Dominance 22.2%
 * Threshold: 5 transactions + 25K EUR total_public_funds
 *
 * Usage: npx tsx scripts/calculate-scores-sql.ts
 */

import { execSync } from "child_process";

const DB = "supabase_db_Menjometre";

function runSQL(label: string, sql: string): string {
  const start = Date.now();
  try {
    const result = execSync(
      `docker exec -i ${DB} psql -U postgres -t -A`,
      { input: sql, stdio: ["pipe", "pipe", "pipe"], maxBuffer: 50 * 1024 * 1024 }
    );
    const ms = Date.now() - start;
    const output = result.toString().trim();
    console.log(`  ${label} (${ms}ms)${output ? " → " + output.substring(0, 200) : ""}`);
    return output;
  } catch (e: any) {
    const ms = Date.now() - start;
    const stderr = e.stderr?.toString().trim().substring(0, 300) || e.message;
    console.warn(`  WARNING: ${label} failed (${ms}ms): ${stderr}`);
    return e.stdout?.toString().trim() || "";
  }
}

function main() {
  console.log("=== Pure SQL Score Calculation v3 ===\n");
  const t0 = Date.now();

  // Step 1: Volume — percentile rank of total_public_funds (grants + contracts)
  console.log("Step 1: Volume scores (percentile of total_public_funds, weight 40%)...");
  runSQL("Volume", `
    WITH eligible AS (
      SELECT id, COALESCE(total_public_funds, total_amount) AS funds
      FROM entities
      WHERE is_anonymized = false
        AND (total_grants + COALESCE(total_contracts, 0)) >= 1
        AND COALESCE(total_public_funds, total_amount) >= 25000
    )
    UPDATE entities e SET score_volume = ROUND((sub.pct * 100)::numeric, 2)
    FROM (
      SELECT id, PERCENT_RANK() OVER (ORDER BY funds ASC) AS pct
      FROM eligible
    ) sub
    WHERE e.id = sub.id;
  `);

  // Step 2: Frequency — percentile rank of (grants + contracts) per year
  console.log("\nStep 2: Frequency scores (percentile of txns/year, weight 30%)...");
  runSQL("Frequency", `
    WITH txns_per_year AS (
      SELECT id,
        (total_grants + COALESCE(total_contracts, 0))::numeric / GREATEST(
          GREATEST(
            COALESCE(last_grant_year, 0), COALESCE(last_contract_year, 0)
          ) - LEAST(
            COALESCE(NULLIF(first_grant_year, 0), 9999),
            COALESCE(NULLIF(first_contract_year, 0), 9999)
          ) + 1,
          1
        ) AS tpy
      FROM entities
      WHERE is_anonymized = false
        AND (COALESCE(first_grant_year, 0) > 0 OR COALESCE(first_contract_year, 0) > 0)
        AND (COALESCE(last_grant_year, 0) > 0 OR COALESCE(last_contract_year, 0) > 0)
    )
    UPDATE entities e SET score_frequency = ROUND((sub.pct * 100)::numeric, 2)
    FROM (
      SELECT id, PERCENT_RANK() OVER (ORDER BY tpy ASC) AS pct
      FROM txns_per_year
      WHERE tpy > 0
    ) sub
    WHERE e.id = sub.id;
  `);

  // Step 3: Weighted Dominance — grants (finalitat_rais) + contracts (CPV-3)
  console.log("\nStep 3: Weighted dominance (grants finalitat_rais + contracts CPV-3, weight 20%)...");

  // 3a: Grant dominance (same as before)
  runSQL("Grant dominance", `
    WITH purpose_entity AS (
      SELECT entity_id,
        COALESCE(finalitat_rais, purpose) AS purpose_key,
        SUM(amount) AS entity_purpose_amount
      FROM grants
      WHERE superseded IS NOT TRUE
        AND is_credit IS NOT TRUE
        AND entity_id IS NOT NULL
        AND COALESCE(finalitat_rais, purpose) IS NOT NULL
      GROUP BY entity_id, COALESCE(finalitat_rais, purpose)
    ),
    primary_purpose AS (
      SELECT DISTINCT ON (entity_id) entity_id, purpose_key, entity_purpose_amount
      FROM purpose_entity
      ORDER BY entity_id, entity_purpose_amount DESC
    ),
    qualifying_purposes AS (
      SELECT purpose_key FROM primary_purpose GROUP BY purpose_key HAVING COUNT(*) >= 10
    ),
    grant_dom AS (
      SELECT pp.entity_id,
        PERCENT_RANK() OVER (PARTITION BY pp.purpose_key ORDER BY pp.entity_purpose_amount) * 100 AS dom_grants
      FROM primary_purpose pp
      JOIN qualifying_purposes qp ON qp.purpose_key = pp.purpose_key
    )
    UPDATE entities e SET score_dominance = ROUND(gd.dom_grants::numeric, 2)
    FROM grant_dom gd WHERE e.id = gd.entity_id;
  `);

  // 3b: Contract dominance (CPV-3) + weighted combination
  runSQL("Contract CPV dominance + weighted combo", `
    WITH contract_cpv AS (
      SELECT entity_id,
        LEFT(SPLIT_PART(cpv_code, '||', 1), 3) AS cpv3,
        SUM(amount) AS cpv_amount
      FROM contracts
      WHERE cpv_code IS NOT NULL AND cpv_code != ''
        AND superseded IS NOT TRUE AND entity_id IS NOT NULL
      GROUP BY entity_id, LEFT(SPLIT_PART(cpv_code, '||', 1), 3)
    ),
    entity_primary_cpv AS (
      SELECT DISTINCT ON (entity_id) entity_id, cpv3, cpv_amount
      FROM contract_cpv
      ORDER BY entity_id, cpv_amount DESC
    ),
    cpv_group_counts AS (
      SELECT cpv3, COUNT(*) AS n FROM entity_primary_cpv GROUP BY cpv3
    ),
    contract_dom AS (
      SELECT epc.entity_id,
        PERCENT_RANK() OVER (PARTITION BY epc.cpv3 ORDER BY epc.cpv_amount) * 100 AS dom_cpv
      FROM entity_primary_cpv epc
      JOIN cpv_group_counts cgc ON cgc.cpv3 = epc.cpv3 AND cgc.n >= 10
    ),
    weighted AS (
      SELECT e.id,
        CASE WHEN COALESCE(e.total_public_funds, 0) = 0 THEN COALESCE(e.score_dominance, 0)
        ELSE ROUND((
          (COALESCE(e.total_amount, 0) / e.total_public_funds) * COALESCE(e.score_dominance, 0) +
          (COALESCE(e.total_contract_amount, 0) / e.total_public_funds) * COALESCE(cd.dom_cpv, 0)
        )::numeric, 2) END AS weighted_dom
      FROM entities e
      LEFT JOIN contract_dom cd ON cd.entity_id = e.id
      WHERE e.total_public_funds >= 25000
        AND (COALESCE(e.total_contract_amount, 0) > 0 OR e.score_dominance IS NOT NULL)
    )
    UPDATE entities e SET score_dominance = w.weighted_dom
    FROM weighted w WHERE e.id = w.id;
  `);

  // Step 4: Final menjometre_score with v3 weights
  console.log("\nStep 4: Computing final menjometre_score (weights 40/30/20/10)...");

  // Reset scores for entities below v3 threshold
  runSQL("Zero below-threshold", `
    UPDATE entities SET menjometre_score = 0
    WHERE (total_grants + COALESCE(total_contracts, 0)) < 1
      OR COALESCE(total_public_funds, total_amount) < 25000
      OR is_anonymized = true;
  `);

  // Weighted score for entities WITHOUT accountability (redistribute: 44.4/33.3/22.2)
  runSQL("3-way weighted (no accountability)", `
    UPDATE entities SET menjometre_score = ROUND(
      (COALESCE(score_volume, 0) * 0.4 +
       COALESCE(score_frequency, 0) * 0.3 +
       COALESCE(score_dominance, 0) * 0.2) / 0.9, 2
    )
    WHERE (total_grants + COALESCE(total_contracts, 0)) >= 1
      AND COALESCE(total_public_funds, total_amount) >= 25000
      AND is_anonymized = false
      AND score_accountability IS NULL;
  `);

  // Weighted score for entities WITH accountability (40/30/20/10)
  runSQL("4-way weighted (with accountability)", `
    UPDATE entities SET menjometre_score = ROUND(
      COALESCE(score_volume, 0) * 0.4 +
      COALESCE(score_frequency, 0) * 0.3 +
      COALESCE(score_dominance, 0) * 0.2 +
      COALESCE(score_accountability, 0) * 0.1, 2
    )
    WHERE (total_grants + COALESCE(total_contracts, 0)) >= 1
      AND COALESCE(total_public_funds, total_amount) >= 25000
      AND is_anonymized = false
      AND score_accountability IS NOT NULL;
  `);

  // Summary stats
  console.log("\nStep 5: Summary...");
  runSQL("Scored entities", `
    SELECT COUNT(*) AS scored FROM entities WHERE menjometre_score > 0;
  `);
  runSQL("Top 10 scores", `
    SELECT slug || '|' || menjometre_score || '|' || score_volume || '|' || score_frequency || '|' || score_dominance
    FROM entities WHERE menjometre_score > 0
    ORDER BY menjometre_score DESC LIMIT 10;
  `);
  runSQL("Contract-only scored", `
    SELECT COUNT(*) FROM entities WHERE menjometre_score > 0 AND total_grants = 0;
  `);

  const totalSec = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`\n=== Scoring v3 Complete in ${totalSec}s ===`);
}

main();
