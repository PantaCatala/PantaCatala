/**
 * Pure SQL score calculation v4 — runs entirely server-side via psql.
 *
 * Scoring components (equal weight, per IMF/Fazekas CRI international standard):
 *   1. Volume:        Percentile rank of total_public_funds (grants + contracts)
 *   2. Frequency:     Percentile rank of transactions_per_year (grants + contracts)
 *   3. Dominance:     Percentile rank within primary purpose/CPV
 *   4. Concurrència:  Market competition in contract awards, optional (>= 25K contracts)
 *   5. Accountability: Pre-computed (score_accountability), optional
 *
 * All components weighted equally (1/N where N = number of active components).
 * Optional components (Concurrència, Accountability) excluded when NULL —
 * remaining components auto-redistribute evenly.
 *
 * Concurrència classification (aligned with EC Single Market Scoreboard):
 *   COMPETITIVE:     Open procedure + num_bidders >= 2
 *   NON-COMPETITIVE: Contracte menor, Negociat sense pub, Adj. directa, OR open + sole bidder
 *   UNKNOWN:         procedure_type NULL, or open + num_bidders NULL, or semi-competitive types
 *
 * Threshold: >= 1 transaction + >= 25K EUR total_public_funds
 * Concurrència activates additionally when total_contract_amount >= 25000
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
  console.log("=== Pure SQL Score Calculation v5 (equal weights, IMF/CRI standard) ===\n");
  const t0 = Date.now();

  // Step 1: Volume — percentile rank of total_public_funds (grants + contracts)
  console.log("Step 1: Volume scores (percentile of total_public_funds, equal weight)...");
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
  console.log("\nStep 2: Frequency scores (percentile of txns/year, equal weight)...");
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
  console.log("\nStep 3: Weighted dominance (grants finalitat_rais + contracts CPV-3, equal weight)...");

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

  // Step 4: Concurrència — market competition in contract awards
  // Aligned with EC Single Market Scoreboard and OCDS Red Flags standards
  console.log("\nStep 4: Concurrència (market competition, equal weight, conditional on >= 25K contracts)...");

  // 4a: Classify contracts and compute Market Competition Index per entity
  runSQL("Market Competition Index", `
    WITH contract_classified AS (
      SELECT
        c.entity_id,
        c.amount,
        CASE
          -- NON-COMPETITIVE: direct awards, negotiated without publicity, sole bidder
          WHEN c.procedure_type IN (
            'Contracte menor',
            'Negociat sense publicitat',
            'Adjudicacions directes no menors',
            'Licitació amb negociació'
          ) THEN 'NON_COMPETITIVE'
          WHEN c.procedure_type IN (
            'Obert', 'Obert simplificat', 'Obert simplificat abreujat', 'Obert Simplificat',
            'Concurs de projectes', 'Restringit', 'Diàleg competitiu',
            'Específic de Sistema Dinàmic d''adquisició'
          ) AND c.num_bidders = 1 THEN 'NON_COMPETITIVE'
          -- COMPETITIVE: open procedure with real competition
          WHEN c.procedure_type IN (
            'Obert', 'Obert simplificat', 'Obert simplificat abreujat', 'Obert Simplificat',
            'Concurs de projectes', 'Restringit', 'Diàleg competitiu',
            'Específic de Sistema Dinàmic d''adquisició'
          ) AND c.num_bidders >= 2 THEN 'COMPETITIVE'
          -- UNKNOWN: open with no bidder data, semi-competitive, or NULL procedure
          ELSE 'UNKNOWN'
        END AS competition_level
      FROM contracts c
      WHERE c.superseded IS NOT TRUE
        AND c.entity_id IS NOT NULL
        AND c.amount > 0
    ),
    entity_competition AS (
      SELECT
        entity_id,
        -- Amount-weighted non-competitive ratio (exclude UNKNOWN from denominator)
        COALESCE(
          SUM(amount) FILTER (WHERE competition_level = 'NON_COMPETITIVE')
          / NULLIF(SUM(amount) FILTER (WHERE competition_level != 'UNKNOWN'), 0),
          0
        ) AS pct_non_competitive,
        SUM(amount) FILTER (WHERE competition_level != 'UNKNOWN') AS classifiable_amount
      FROM contract_classified
      GROUP BY entity_id
    ),
    eligible_concurrencia AS (
      SELECT
        ec.entity_id,
        -- HIGH value = HIGH non-competitive ratio = BAD (score alto = malo)
        ec.pct_non_competitive * 100 AS idx_market_raw
      FROM entity_competition ec
      JOIN entities e ON e.id = ec.entity_id
      WHERE e.total_contract_amount >= 25000
        AND ec.classifiable_amount > 0
        AND e.is_anonymized = false
    )
    -- M2: Absolute values instead of PERCENT_RANK (per EC Scoreboard methodology)
    -- score = pct_non_competitive directly. 89% non-competitive = score 89. Interpretable.
    UPDATE entities e
    SET idx_market_competition = ROUND(sub.idx_market_raw::numeric, 2)
    FROM (SELECT entity_id, idx_market_raw FROM eligible_concurrencia) sub
    WHERE e.id = sub.entity_id;
  `);

  // 4b: Compute score_concurrencia (with conditional fragmentation)
  // Fragmentation activates only when fragmentation_count >= 5 AND fragmentation_risk >= 5%
  runSQL("Concurrència composite", `
    -- M2: Fragmentation also absolute. frag_pct = % of contracts in near-threshold range.
    -- Capped at 100. Most entities have 0 (no fragmentation) → score contribution = 0.
    WITH frag_eligible AS (
      SELECT id,
        LEAST(100, (fragmentation_count::float / NULLIF(total_contracts, 0)) * 500) AS frag_score
      FROM entities
      WHERE total_contract_amount >= 25000
        AND fragmentation_count >= 5
        AND fragmentation_risk >= 5
        AND is_anonymized = false
    )
    UPDATE entities e SET score_concurrencia = ROUND(
      CASE
        -- Entities WITH fragmentation data: 70% market + 30% fragmentation
        WHEN fe.frag_score IS NOT NULL THEN
          0.70 * COALESCE(e.idx_market_competition, 0) + 0.30 * fe.frag_score
        -- Entities WITHOUT fragmentation: 100% market competition
        ELSE e.idx_market_competition
      END::numeric, 2
    )
    FROM (SELECT id FROM entities WHERE total_contract_amount >= 25000 AND idx_market_competition IS NOT NULL AND is_anonymized = false) eligible
    LEFT JOIN frag_eligible fe ON fe.id = eligible.id
    WHERE e.id = eligible.id;
  `);

  runSQL("Concurrència stats", `
    SELECT
      COUNT(*) FILTER (WHERE score_concurrencia IS NOT NULL) AS with_concurrencia,
      COUNT(*) FILTER (WHERE score_concurrencia IS NULL AND menjometre_score > 0) AS scored_without,
      ROUND(AVG(score_concurrencia)::numeric, 1) AS avg_score,
      ROUND(MIN(score_concurrencia)::numeric, 1) AS min_score,
      ROUND(MAX(score_concurrencia)::numeric, 1) AS max_score
    FROM entities;
  `);

  // Step 5: Final menjometre_score with v4 dynamic weights
  // Single UPDATE handles all combinations of optional components
  console.log("\nStep 5: Computing final menjometre_score (v5 equal weights)...");

  // Reset scores for entities below threshold
  runSQL("Zero below-threshold", `
    UPDATE entities SET menjometre_score = 0, score_concurrencia = NULL
    WHERE (total_grants + COALESCE(total_contracts, 0)) < 1
      OR COALESCE(total_public_funds, total_amount) < 25000
      OR is_anonymized = true;
  `);

  // Equal weight formula (per IMF/Fazekas CRI standard): 1/N for each active component.
  // N = 3 (base) + 1 if concurrencia + 1 if accountability
  runSQL("Equal-weight score (v5)", `
    UPDATE entities SET menjometre_score = ROUND(
      (
        COALESCE(score_volume, 0)
      + COALESCE(score_frequency, 0)
      + COALESCE(score_dominance, 0)
      + CASE WHEN score_concurrencia IS NOT NULL THEN score_concurrencia ELSE 0 END
      + CASE WHEN score_accountability IS NOT NULL THEN score_accountability ELSE 0 END
      ) / NULLIF(
        3
      + CASE WHEN score_concurrencia IS NOT NULL THEN 1 ELSE 0 END
      + CASE WHEN score_accountability IS NOT NULL THEN 1 ELSE 0 END
      , 0)
    ::numeric, 2)
    WHERE (total_grants + COALESCE(total_contracts, 0)) >= 1
      AND COALESCE(total_public_funds, total_amount) >= 25000
      AND is_anonymized = false;
  `);

  // Summary stats
  console.log("\nStep 6: Summary...");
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

  // Versembrant SCCL check (case study from brainstorm)
  runSQL("Versembrant SCCL", `
    SELECT slug || ' | score=' || menjometre_score || ' | concurrencia=' || COALESCE(score_concurrencia::text, 'NULL')
      || ' | market=' || COALESCE(idx_market_competition::text, 'NULL')
      || ' | vol=' || COALESCE(score_volume::text, 'NULL')
    FROM entities WHERE cif = 'F67196451';
  `);

  const totalSec = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`\n=== Scoring v5 (equal weights) Complete in ${totalSec}s ===`);
}

main();
