-- P1 Fix: Revoke write permissions on budget_transfers for anon/authenticated
-- Only the sync script (running as postgres/service_role) should write to this table

REVOKE INSERT, UPDATE, DELETE ON budget_transfers FROM anon, authenticated;

-- Also cap p_limit in get_budget_top_entities to prevent DoS (P2 fix #006)
CREATE OR REPLACE FUNCTION get_budget_top_entities(
  p_year INT DEFAULT NULL,
  p_limit INT DEFAULT 50,
  p_offset INT DEFAULT 0,
  p_search TEXT DEFAULT NULL
)
RETURNS TABLE(
  entity_slug TEXT,
  entity_name TEXT,
  entity_cif TEXT,
  total_executed NUMERIC,
  total_approved NUMERIC,
  department TEXT
)
LANGUAGE sql STABLE AS $$
  SELECT
    bt.entity_slug,
    e.name,
    e.cif,
    SUM(bt.executed_amount)::NUMERIC,
    SUM(bt.approved_budget)::NUMERIC,
    (ARRAY_AGG(bt.department ORDER BY bt.executed_amount DESC))[1]
  FROM budget_transfers bt
  JOIN entities e ON bt.entity_id = e.id
  WHERE (p_year IS NULL OR bt.fiscal_year = p_year)
    AND (p_search IS NULL OR e.name ILIKE '%' || LEFT(p_search, 100) || '%')
  GROUP BY bt.entity_id, bt.entity_slug, e.name, e.cif
  ORDER BY SUM(bt.executed_amount) DESC
  LIMIT LEAST(p_limit, 200) OFFSET p_offset;
$$;

GRANT EXECUTE ON FUNCTION get_budget_top_entities(INT, INT, INT, TEXT) TO anon, authenticated;

-- Rollback:
-- GRANT INSERT, UPDATE, DELETE ON budget_transfers TO anon, authenticated;
