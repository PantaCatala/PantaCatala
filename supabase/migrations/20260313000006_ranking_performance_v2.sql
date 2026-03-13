-- Performance v2: Materialize slow ranking queries
-- Replaces: 2x getYearRange() scans, get_yearly_by_category() live join, getFilterOptions() year scan

-- 1. Materialized view for yearly category data (replaces get_yearly_by_category RPC live join)
CREATE MATERIALIZED VIEW IF NOT EXISTS yearly_category_mv AS
SELECT
  ys.year::INT AS year,
  SUM(ys.total_amount) as total,
  SUM(CASE WHEN e.name ILIKE '%fundaci%' THEN ys.total_amount ELSE 0 END) as fundacions,
  SUM(CASE WHEN e.is_tercer_sector = true THEN ys.total_amount ELSE 0 END) as tercer_sector,
  SUM(CASE WHEN e.is_observatory = true THEN ys.total_amount ELSE 0 END) as observatoris,
  SUM(CASE WHEN e.beneficiary_type IN ('PFA', 'GRA') THEN ys.total_amount ELSE 0 END) as empreses,
  SUM(CASE WHEN e.is_premsa = true THEN ys.total_amount ELSE 0 END) as premsa,
  SUM(CASE WHEN e.is_person = true THEN ys.total_amount ELSE 0 END) as persones
FROM entity_yearly_stats ys
JOIN entities e ON e.id = ys.entity_id
WHERE e.total_grants > 0
GROUP BY ys.year
ORDER BY ys.year;

CREATE UNIQUE INDEX ON yearly_category_mv (year);

-- 2. Replace get_yearly_by_category to read from matview instead of live join
CREATE OR REPLACE FUNCTION get_yearly_by_category()
RETURNS TABLE(year INT, total NUMERIC, fundacions NUMERIC, tercer_sector NUMERIC,
              observatoris NUMERIC, empreses NUMERIC, premsa NUMERIC, persones NUMERIC) AS $$
  SELECT * FROM yearly_category_mv;
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- 3. Materialized view for entity year range (replaces 2 full scans on entities)
CREATE MATERIALIZED VIEW IF NOT EXISTS entity_year_range_mv AS
SELECT MIN(first_grant_year) AS min_year, MAX(last_grant_year) AS max_year
FROM entities WHERE total_amount > 0 AND first_grant_year IS NOT NULL AND last_grant_year IS NOT NULL;

CREATE UNIQUE INDEX ON entity_year_range_mv (min_year, max_year);

-- 4. Index on entity_yearly_stats(year) for filter queries
CREATE INDEX IF NOT EXISTS idx_entity_yearly_stats_year ON entity_yearly_stats(year DESC);

-- 5. Drop redundant index (idx_entities_ranking covers same use case)
DROP INDEX IF EXISTS idx_entities_total_amount;
