-- Performance optimization for ranking page
-- Fixes: 9.5s department scan (20M rows), missing index for ranking queries

-- 1. Materialized view for unique departments (avoids 9.5s full scan on 20M grants)
CREATE MATERIALIZED VIEW IF NOT EXISTS ranking_filter_options_mv AS
SELECT DISTINCT department FROM grants
WHERE superseded IS NOT TRUE AND department IS NOT NULL
ORDER BY department;

CREATE UNIQUE INDEX ON ranking_filter_options_mv (department);

-- 2. RPC to read department filter options
CREATE OR REPLACE FUNCTION get_ranking_departments()
RETURNS TABLE(department TEXT)
LANGUAGE sql STABLE
AS $$ SELECT department FROM ranking_filter_options_mv; $$;

-- 3. Partial index for ranking queries (total_grants > 0 sorted by total_amount)
-- The existing idx_entities_total_amount only covers WHERE total_amount > 0
CREATE INDEX IF NOT EXISTS idx_entities_ranking
  ON entities(total_amount DESC)
  WHERE total_grants > 0;
