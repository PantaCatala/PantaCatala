-- =============================================================
-- Server-side aggregation + scoring functions
-- Replaces aggregate-stats.ts + calculate-scores-fast.ts
-- Runs in seconds instead of 30+ minutes
-- =============================================================

-- 1. Aggregate entity stats from grants (excludes superseded)
CREATE OR REPLACE FUNCTION aggregate_entity_stats()
RETURNS TABLE(entities_updated BIGINT, yearly_stats_upserted BIGINT) AS $$
DECLARE
  v_entities_updated BIGINT;
  v_yearly_upserted BIGINT;
BEGIN
  -- Update entity totals from non-superseded grants
  WITH agg AS (
    SELECT
      entity_slug,
      SUM(amount) AS total_amount,
      COUNT(*) AS total_grants,
      MIN(grant_year) AS first_grant_year,
      MAX(grant_year) AS last_grant_year
    FROM grants
    WHERE (superseded IS NULL OR superseded = false)
      AND entity_slug IS NOT NULL
    GROUP BY entity_slug
  )
  UPDATE entities e
  SET
    total_amount = agg.total_amount,
    total_grants = agg.total_grants,
    first_grant_year = agg.first_grant_year,
    last_grant_year = agg.last_grant_year,
    updated_at = NOW()
  FROM agg
  WHERE e.slug = agg.entity_slug;

  GET DIAGNOSTICS v_entities_updated = ROW_COUNT;

  -- Zero out entities with no non-superseded grants
  UPDATE entities
  SET total_amount = 0, total_grants = 0,
      first_grant_year = NULL, last_grant_year = NULL,
      updated_at = NOW()
  WHERE slug NOT IN (
    SELECT DISTINCT entity_slug FROM grants
    WHERE (superseded IS NULL OR superseded = false)
      AND entity_slug IS NOT NULL
  ) AND (total_grants > 0 OR total_amount > 0);

  -- Upsert yearly stats
  WITH yearly AS (
    SELECT
      g.entity_id,
      g.grant_year AS year,
      SUM(g.amount) AS total_amount,
      COUNT(*) AS grant_count,
      ARRAY_AGG(DISTINCT g.department) FILTER (WHERE g.department IS NOT NULL) AS departments,
      ARRAY_AGG(DISTINCT COALESCE(g.finalitat_rais, g.purpose)) FILTER (WHERE COALESCE(g.finalitat_rais, g.purpose) IS NOT NULL) AS purposes
    FROM grants g
    WHERE (g.superseded IS NULL OR g.superseded = false)
      AND g.entity_id IS NOT NULL
      AND g.grant_year IS NOT NULL
    GROUP BY g.entity_id, g.grant_year
  )
  INSERT INTO entity_yearly_stats (entity_id, year, total_amount, grant_count, departments, purposes)
  SELECT entity_id, year, total_amount, grant_count, departments, purposes
  FROM yearly
  ON CONFLICT (entity_id, year) DO UPDATE SET
    total_amount = EXCLUDED.total_amount,
    grant_count = EXCLUDED.grant_count,
    departments = EXCLUDED.departments,
    purposes = EXCLUDED.purposes;

  GET DIAGNOSTICS v_yearly_upserted = ROW_COUNT;

  RETURN QUERY SELECT v_entities_updated, v_yearly_upserted;
END;
$$ LANGUAGE plpgsql;


-- 2. Calculate all scores in-database
CREATE OR REPLACE FUNCTION calculate_entity_scores(
  p_min_grants INTEGER DEFAULT 3,
  p_min_amount NUMERIC DEFAULT 5000,
  p_min_purpose_total NUMERIC DEFAULT 100000
)
RETURNS TABLE(scored BIGINT, excluded BIGINT) AS $$
DECLARE
  v_scored BIGINT;
  v_excluded BIGINT;
BEGIN
  -- Combined scoring in one UPDATE using subqueries / CTEs
  WITH
  -- Volume: percentile rank of total_amount
  volume AS (
    SELECT id,
      CASE WHEN COUNT(*) OVER () > 1
        THEN PERCENT_RANK() OVER (ORDER BY total_amount) * 100
        ELSE 50
      END AS score
    FROM entities
  ),
  -- Concentration: HHI of department distribution
  dept_shares AS (
    SELECT
      g.entity_id,
      g.department,
      SUM(g.amount) / NULLIF(e.total_amount, 0) AS share
    FROM grants g
    JOIN entities e ON e.id = g.entity_id
    WHERE (g.superseded IS NULL OR g.superseded = false)
      AND g.entity_id IS NOT NULL
      AND e.total_amount > 0
    GROUP BY g.entity_id, g.department, e.total_amount
  ),
  concentration AS (
    SELECT entity_id AS id,
      LEAST(SUM(share * share) * 100, 100) AS score
    FROM dept_shares
    GROUP BY entity_id
  ),
  -- Recurrence: max consecutive years / possible years
  entity_years AS (
    SELECT entity_id, year,
      year - ROW_NUMBER() OVER (PARTITION BY entity_id ORDER BY year) AS grp
    FROM entity_yearly_stats
  ),
  streaks AS (
    SELECT entity_id, COUNT(*) AS streak_len
    FROM entity_years
    GROUP BY entity_id, grp
  ),
  max_streaks AS (
    SELECT entity_id AS id, MAX(streak_len) AS max_streak
    FROM streaks
    GROUP BY entity_id
  ),
  recurrence AS (
    SELECT ms.id,
      CASE
        WHEN e.last_grant_year - e.first_grant_year + 1 < 2 THEN 0
        ELSE LEAST(ms.max_streak::NUMERIC / (e.last_grant_year - e.first_grant_year + 1) * 100, 100)
      END AS score
    FROM max_streaks ms
    JOIN entities e ON e.id = ms.id
    WHERE e.first_grant_year IS NOT NULL AND e.last_grant_year IS NOT NULL
  ),
  -- Dominance: max share of any material purpose
  purpose_totals AS (
    SELECT
      COALESCE(finalitat_rais, purpose) AS purpose_key,
      SUM(amount) AS total
    FROM grants
    WHERE (superseded IS NULL OR superseded = false)
      AND COALESCE(finalitat_rais, purpose) IS NOT NULL
    GROUP BY COALESCE(finalitat_rais, purpose)
    HAVING SUM(amount) >= p_min_purpose_total
  ),
  entity_purpose AS (
    SELECT
      g.entity_id,
      COALESCE(g.finalitat_rais, g.purpose) AS purpose_key,
      SUM(g.amount) AS entity_amount
    FROM grants g
    WHERE (g.superseded IS NULL OR g.superseded = false)
      AND g.entity_id IS NOT NULL
      AND COALESCE(g.finalitat_rais, g.purpose) IS NOT NULL
    GROUP BY g.entity_id, COALESCE(g.finalitat_rais, g.purpose)
  ),
  dominance AS (
    SELECT ep.entity_id AS id,
      LEAST(MAX(ep.entity_amount / pt.total) * 100, 100) AS score
    FROM entity_purpose ep
    JOIN purpose_totals pt ON pt.purpose_key = ep.purpose_key
    GROUP BY ep.entity_id
  ),
  -- Combine all scores
  combined AS (
    SELECT
      e.id,
      ROUND(COALESCE(v.score, 0)::NUMERIC, 2) AS sv,
      ROUND(COALESCE(c.score, 0)::NUMERIC, 2) AS sc,
      ROUND(COALESCE(r.score, 0)::NUMERIC, 2) AS sr,
      ROUND(COALESCE(d.score, 0)::NUMERIC, 2) AS sd,
      e.total_grants,
      e.total_amount
    FROM entities e
    LEFT JOIN volume v ON v.id = e.id
    LEFT JOIN concentration c ON c.id = e.id
    LEFT JOIN recurrence r ON r.id = e.id
    LEFT JOIN dominance d ON d.id = e.id
  )
  UPDATE entities e
  SET
    score_volume = c.sv,
    score_concentration = c.sc,
    score_recurrence = c.sr,
    score_dominance = c.sd,
    menjometre_score = CASE
      WHEN c.total_grants >= p_min_grants AND c.total_amount >= p_min_amount
      THEN ROUND((c.sv + c.sc + c.sr + c.sd) / 4, 2)
      ELSE 0
    END
  FROM combined c
  WHERE e.id = c.id;

  -- Count results
  SELECT COUNT(*) INTO v_scored FROM entities
  WHERE menjometre_score > 0;

  SELECT COUNT(*) INTO v_excluded FROM entities
  WHERE menjometre_score = 0 AND total_grants > 0;

  RETURN QUERY SELECT v_scored, v_excluded;
END;
$$ LANGUAGE plpgsql;
