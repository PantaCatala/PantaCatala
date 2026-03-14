-- Fix 1: Correct entities with first_grant_year < 2016 (erroneous year 1900 etc.)
UPDATE entities e SET first_grant_year = sub.min_year
FROM (
  SELECT entity_slug, MIN(grant_year) AS min_year
  FROM grants WHERE superseded IS NOT TRUE AND grant_year >= 2016
  GROUP BY entity_slug
) sub
WHERE e.slug = sub.entity_slug AND e.first_grant_year < 2016;

-- Fix 2: Recreate entity_year_range_mv with safety filter >= 2016
DROP MATERIALIZED VIEW IF EXISTS entity_year_range_mv;
CREATE MATERIALIZED VIEW entity_year_range_mv AS
SELECT MIN(first_grant_year) AS min_year, MAX(last_grant_year) AS max_year
FROM entities
WHERE total_amount > 0 AND first_grant_year >= 2016 AND last_grant_year IS NOT NULL;

CREATE UNIQUE INDEX ON entity_year_range_mv (min_year, max_year);

-- Fix 3: Recreate homepage_stats_mv so grant_count includes ALL entities (anonymized too)
DROP MATERIALIZED VIEW IF EXISTS homepage_stats_mv;
CREATE MATERIALIZED VIEW homepage_stats_mv AS
SELECT
  COALESCE(SUM(total_amount) FILTER (WHERE is_anonymized = FALSE AND is_person = FALSE), 0)::NUMERIC AS total_amount,
  COUNT(*) FILTER (WHERE is_anonymized = FALSE AND is_person = FALSE)::BIGINT AS entity_count,
  COALESCE(SUM(total_grants), 0)::BIGINT AS grant_count
FROM entities
WHERE total_grants > 0;

CREATE UNIQUE INDEX ON homepage_stats_mv (total_amount);

-- Refresh
REFRESH MATERIALIZED VIEW homepage_stats_mv;
REFRESH MATERIALIZED VIEW entity_year_range_mv;
