-- RPC function for homepage stats
-- Uses pre-aggregated entities table instead of scanning grants (16M+ rows would timeout on anon's 3s limit)
CREATE OR REPLACE FUNCTION get_homepage_stats()
RETURNS TABLE(total_amount NUMERIC, entity_count BIGINT, grant_count BIGINT) AS $$
  SELECT
    COALESCE(SUM(e.total_amount), 0)::NUMERIC as total_amount,
    COUNT(*)::BIGINT as entity_count,
    COALESCE(SUM(e.total_grants), 0)::BIGINT as grant_count
  FROM entities e
  WHERE e.total_grants > 0;
$$ LANGUAGE sql SECURITY DEFINER STABLE;

GRANT EXECUTE ON FUNCTION get_homepage_stats() TO anon, authenticated;
