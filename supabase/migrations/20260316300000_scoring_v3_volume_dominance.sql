-- =============================================================
-- Scoring V3: Fix volume and dominance components
--
-- Volume: percentile within scored population only (not all entities)
-- Dominance: per-purpose percentile rank (not share of purpose total)
-- =============================================================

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
  WITH
  -- Volume: percentile rank of total_amount WITHIN SCORED POPULATION ONLY
  volume AS (
    SELECT id,
      CASE WHEN COUNT(*) OVER () > 1
        THEN PERCENT_RANK() OVER (ORDER BY total_amount) * 100
        ELSE 50
      END AS score
    FROM entities
    WHERE is_anonymized = false
      AND total_grants >= p_min_grants
      AND total_amount >= p_min_amount
  ),
  -- Concentration: HHI of department distribution (unchanged)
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
  -- Recurrence: max consecutive years / possible years (unchanged)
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
  -- Dominance V3: percentile rank within primary purpose
  purpose_entity AS (
    SELECT
      g.entity_id,
      COALESCE(g.finalitat_rais, g.purpose) AS purpose_key,
      SUM(g.amount) AS entity_purpose_amount
    FROM grants g
    WHERE (g.superseded IS NULL OR g.superseded = false)
      AND g.entity_id IS NOT NULL
      AND COALESCE(g.finalitat_rais, g.purpose) IS NOT NULL
    GROUP BY g.entity_id, COALESCE(g.finalitat_rais, g.purpose)
  ),
  -- Each entity's top purpose by amount
  primary_purpose AS (
    SELECT DISTINCT ON (entity_id) entity_id, purpose_key, entity_purpose_amount
    FROM purpose_entity
    ORDER BY entity_id, entity_purpose_amount DESC
  ),
  -- Only purposes with 10+ entities
  qualifying_purposes AS (
    SELECT purpose_key
    FROM primary_purpose
    GROUP BY purpose_key
    HAVING COUNT(*) >= 10
  ),
  dominance AS (
    SELECT pp.entity_id AS id,
      PERCENT_RANK() OVER (PARTITION BY pp.purpose_key ORDER BY pp.entity_purpose_amount) * 100 AS score
    FROM primary_purpose pp
    JOIN qualifying_purposes qp ON qp.purpose_key = pp.purpose_key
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
      WHEN c.total_grants >= p_min_grants AND c.total_amount >= p_min_amount AND e.score_accountability IS NOT NULL
      THEN ROUND((c.sv + c.sc + c.sr + c.sd + COALESCE(e.score_accountability, 0)) / 5, 2)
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
