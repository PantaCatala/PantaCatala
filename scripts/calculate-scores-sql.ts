/**
 * Pure SQL score calculation — runs entirely server-side via psql.
 *
 * Replaces calculate-scores-fast.ts (which streams ~20M grants through PostgREST).
 * This version does all computation in Postgres: ~30s vs ~30min.
 *
 * Scoring components (equal weight):
 *   1. Volume:        Percentile rank of total_amount
 *   2. Concentration: HHI of department distribution
 *   3. Recurrence:    Max consecutive grant years / total possible years
 *   4. Dominance:     Max share of any material purpose (>100K total)
 *   5. Accountability: Pre-computed (score_accountability), optional
 *
 * Final score: 4-way average (25% each) without accountability,
 *              5-way average (20% each) when accountability exists.
 *
 * Thresholds: 3+ grants AND 5K+ EUR to be scored. Below = score 0.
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
  console.log("=== Pure SQL Score Calculation ===\n");
  const t0 = Date.now();

  // Step 1: Volume — percentile rank of total_amount (within scored population only)
  console.log("Step 1: Volume scores (percentile rank within scored population)...");
  runSQL("Volume", `
    WITH eligible AS (
      SELECT id, total_amount
      FROM entities
      WHERE is_anonymized = false
        AND total_grants >= 3
        AND total_amount >= 5000
    )
    UPDATE entities e SET score_volume = ROUND((sub.pct * 100)::numeric, 2)
    FROM (
      SELECT id, PERCENT_RANK() OVER (ORDER BY total_amount ASC) AS pct
      FROM eligible
    ) sub
    WHERE e.id = sub.id;
  `);

  // Step 2: Concentration — HHI of department distribution
  console.log("\nStep 2: Concentration scores (HHI)...");
  runSQL("Concentration", `
    WITH dept_totals AS (
      SELECT g.entity_id, g.department, SUM(g.amount) AS dept_amount
      FROM grants g
      WHERE g.superseded IS NOT TRUE AND g.entity_id IS NOT NULL
      GROUP BY g.entity_id, g.department
    ),
    entity_totals AS (
      SELECT entity_id, SUM(dept_amount) AS total
      FROM dept_totals
      GROUP BY entity_id
    ),
    hhi AS (
      SELECT dt.entity_id,
        LEAST(ROUND(SUM(POW(dt.dept_amount / NULLIF(et.total, 0), 2)) * 100 * 100, 2) / 100, 100) AS score
      FROM dept_totals dt
      JOIN entity_totals et ON dt.entity_id = et.entity_id
      WHERE et.total > 0
      GROUP BY dt.entity_id
    )
    UPDATE entities e SET score_concentration = COALESCE(hhi.score, 0)
    FROM hhi
    WHERE e.id = hhi.entity_id;
  `);

  // Step 3: Recurrence — max consecutive grant years / total possible years
  console.log("\nStep 3: Recurrence scores (consecutive years)...");
  runSQL("Recurrence", `
    WITH entity_years AS (
      SELECT DISTINCT entity_id, year
      FROM entity_yearly_stats
      WHERE year IS NOT NULL
    ),
    -- Island technique: subtract row_number to group consecutive years
    islands AS (
      SELECT entity_id, year,
        year - ROW_NUMBER() OVER (PARTITION BY entity_id ORDER BY year) AS grp
      FROM entity_years
    ),
    streaks AS (
      SELECT entity_id, COUNT(*) AS streak_len
      FROM islands
      GROUP BY entity_id, grp
    ),
    max_streaks AS (
      SELECT entity_id, MAX(streak_len) AS max_streak
      FROM streaks
      GROUP BY entity_id
    )
    UPDATE entities e SET score_recurrence = CASE
      WHEN e.last_grant_year IS NULL OR e.first_grant_year IS NULL
           OR (e.last_grant_year - e.first_grant_year + 1) < 2 THEN 0
      ELSE LEAST(
        ROUND((ms.max_streak::numeric / (e.last_grant_year - e.first_grant_year + 1)) * 100 * 100, 0) / 100,
        100
      )
    END
    FROM max_streaks ms
    WHERE e.id = ms.entity_id;
  `);

  // Step 4: Dominance — percentile rank within primary purpose
  console.log("\nStep 4: Dominance scores (per-purpose percentile)...");
  runSQL("Dominance", `
    WITH purpose_entity AS (
      SELECT entity_id,
        COALESCE(finalitat_rais, purpose) AS purpose_key,
        SUM(amount) AS entity_purpose_amount
      FROM grants
      WHERE superseded IS NOT TRUE
        AND entity_id IS NOT NULL
        AND COALESCE(finalitat_rais, purpose) IS NOT NULL
      GROUP BY entity_id, COALESCE(finalitat_rais, purpose)
    ),
    -- Each entity's top purpose by amount
    primary_purpose AS (
      SELECT DISTINCT ON (entity_id) entity_id, purpose_key, entity_purpose_amount
      FROM purpose_entity
      ORDER BY entity_id, entity_purpose_amount DESC
    ),
    -- Only purposes with 10+ entities (meaningful comparison)
    qualifying_purposes AS (
      SELECT purpose_key
      FROM primary_purpose
      GROUP BY purpose_key
      HAVING COUNT(*) >= 10
    ),
    -- Percentile rank within each purpose
    purpose_ranks AS (
      SELECT pp.entity_id,
        PERCENT_RANK() OVER (PARTITION BY pp.purpose_key ORDER BY pp.entity_purpose_amount) * 100 AS dom_score
      FROM primary_purpose pp
      JOIN qualifying_purposes qp ON qp.purpose_key = pp.purpose_key
    )
    UPDATE entities e SET score_dominance = ROUND(pr.dom_score::numeric, 2)
    FROM purpose_ranks pr
    WHERE e.id = pr.entity_id;
  `);

  // Step 5: Final menjometre_score
  console.log("\nStep 5: Computing final menjometre_score...");

  // Reset scores for entities below threshold
  runSQL("Zero below-threshold", `
    UPDATE entities SET menjometre_score = 0
    WHERE total_grants < 3 OR total_amount < 5000 OR is_anonymized = true;
  `);

  // 4-way average for entities WITHOUT accountability
  runSQL("4-way average (no accountability)", `
    UPDATE entities SET menjometre_score = ROUND(
      (COALESCE(score_volume, 0) + COALESCE(score_concentration, 0) +
       COALESCE(score_recurrence, 0) + COALESCE(score_dominance, 0)) / 4.0, 2
    )
    WHERE total_grants >= 3 AND total_amount >= 5000
      AND is_anonymized = false
      AND score_accountability IS NULL;
  `);

  // 5-way average for entities WITH accountability
  runSQL("5-way average (with accountability)", `
    UPDATE entities SET menjometre_score = ROUND(
      (COALESCE(score_volume, 0) + COALESCE(score_concentration, 0) +
       COALESCE(score_recurrence, 0) + COALESCE(score_dominance, 0) +
       COALESCE(score_accountability, 0)) / 5.0, 2
    )
    WHERE total_grants >= 3 AND total_amount >= 5000
      AND is_anonymized = false
      AND score_accountability IS NOT NULL;
  `);

  // Summary stats
  console.log("\nStep 6: Summary...");
  runSQL("Scored entities", `
    SELECT COUNT(*) AS scored FROM entities WHERE menjometre_score > 0;
  `);
  runSQL("Top 10 scores", `
    SELECT slug, menjometre_score, score_volume, score_concentration, score_recurrence, score_dominance
    FROM entities WHERE menjometre_score > 0
    ORDER BY menjometre_score DESC LIMIT 10;
  `);

  const totalSec = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`\n=== Scoring Complete in ${totalSec}s ===`);
}

main();
