-- Performance optimization: index + materialized view for homepage
-- Eliminates ~1.7s full table scan on every homepage load

-- 1. Partial index for top-N queries (ranking, homepage top-10)
CREATE INDEX IF NOT EXISTS idx_entities_total_amount
  ON entities(total_amount DESC)
  WHERE total_amount > 0;

-- 2. Materialized view for homepage aggregate stats
CREATE MATERIALIZED VIEW IF NOT EXISTS homepage_stats_mv AS
SELECT
  COALESCE(SUM(total_amount), 0)::NUMERIC AS total_amount,
  COUNT(*)::BIGINT AS entity_count,
  COALESCE(SUM(total_grants), 0)::BIGINT AS grant_count
FROM entities
WHERE total_grants > 0;

-- Unique index required for REFRESH CONCURRENTLY
CREATE UNIQUE INDEX ON homepage_stats_mv (total_amount);

-- 3. Rewrite RPC to read from materialized view instead of scanning entities
CREATE OR REPLACE FUNCTION get_homepage_stats()
RETURNS TABLE(total_amount NUMERIC, entity_count BIGINT, grant_count BIGINT) AS $$
  SELECT total_amount, entity_count, grant_count FROM homepage_stats_mv;
$$ LANGUAGE sql SECURITY DEFINER STABLE;
