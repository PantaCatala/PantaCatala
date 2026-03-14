-- Add 3-year recent totals to homepage stats for accurate "per contribuent / any" calculation
-- Previously divided all-time total (~28.2B over 2016-2026) by single-year declarants, inflating ~10x
-- Uses 3 complete years before the max year (e.g. 2023-2025, excluding incomplete 2026)

DROP FUNCTION IF EXISTS get_homepage_stats();
CREATE OR REPLACE FUNCTION get_homepage_stats()
RETURNS TABLE(
  total_amount NUMERIC, entity_count BIGINT, grant_count BIGINT,
  person_count BIGINT, person_amount NUMERIC,
  recent_amount NUMERIC, recent_grant_count BIGINT,
  recent_first_year INT, recent_last_year INT
) AS $$
  WITH recent AS (
    SELECT
      COALESCE(SUM(ys.total_amount), 0) AS amount,
      COALESCE(SUM(ys.grant_count), 0) AS grants,
      MIN(ys.year) AS first_year,
      MAX(ys.year) AS last_year
    FROM entity_yearly_stats ys
    WHERE ys.year >= (SELECT MAX(y2.year) - 3 FROM entity_yearly_stats y2)
      AND ys.year < (SELECT MAX(y2.year) FROM entity_yearly_stats y2)
  )
  SELECT
    h.total_amount, h.entity_count, h.grant_count,
    p.person_count, p.total_amount AS person_amount,
    r.amount::NUMERIC AS recent_amount,
    r.grants::BIGINT AS recent_grant_count,
    r.first_year::INT AS recent_first_year,
    r.last_year::INT AS recent_last_year
  FROM homepage_stats_mv h, person_stats_mv p, recent r;
$$ LANGUAGE sql SECURITY DEFINER STABLE;

GRANT EXECUTE ON FUNCTION get_homepage_stats() TO anon, authenticated;
