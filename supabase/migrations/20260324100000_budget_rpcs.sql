-- Budget transfer RPC functions + FK fix
-- Depends on: 20260324000000_budget_transfers.sql

-- Fix: Add ON DELETE CASCADE to entity FK (consistent with all other child tables)
ALTER TABLE budget_transfers DROP CONSTRAINT IF EXISTS budget_transfers_entity_id_fkey;
ALTER TABLE budget_transfers ADD CONSTRAINT budget_transfers_entity_id_fkey
  FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE;

-- Drop existing functions (may have different signatures)
DROP FUNCTION IF EXISTS get_budget_yearly_totals();
DROP FUNCTION IF EXISTS get_budget_top_entities(INTEGER, INTEGER, TEXT);
DROP FUNCTION IF EXISTS get_budget_top_entities(INTEGER, INTEGER, INTEGER, TEXT);

-- 1. Yearly totals for evolution chart
CREATE OR REPLACE FUNCTION get_budget_yearly_totals()
RETURNS TABLE (
  fiscal_year INTEGER,
  total_executed NUMERIC,
  total_approved NUMERIC,
  entity_count BIGINT
) LANGUAGE sql STABLE AS $$
  SELECT
    bt.fiscal_year,
    SUM(bt.executed_amount)::NUMERIC,
    SUM(bt.approved_budget)::NUMERIC,
    COUNT(DISTINCT bt.entity_id)
  FROM budget_transfers bt
  WHERE bt.entity_id IS NOT NULL
  GROUP BY bt.fiscal_year
  ORDER BY bt.fiscal_year;
$$;

GRANT EXECUTE ON FUNCTION get_budget_yearly_totals() TO anon, authenticated;

-- 2. Top entities for ranking + donut (with pagination + search)
CREATE OR REPLACE FUNCTION get_budget_top_entities(
  p_year INTEGER DEFAULT NULL,
  p_limit INTEGER DEFAULT 50,
  p_offset INTEGER DEFAULT 0,
  p_search TEXT DEFAULT NULL
)
RETURNS TABLE (
  entity_slug TEXT,
  entity_name TEXT,
  entity_cif TEXT,
  total_executed NUMERIC,
  total_approved NUMERIC,
  department TEXT
) LANGUAGE sql STABLE AS $$
  SELECT
    bt.entity_slug,
    e.name,
    e.cif,
    SUM(bt.executed_amount)::NUMERIC,
    SUM(bt.approved_budget)::NUMERIC,
    STRING_AGG(DISTINCT bt.department, ', ' ORDER BY bt.department)
  FROM budget_transfers bt
  JOIN entities e ON bt.entity_id = e.id
  WHERE (p_year IS NULL OR bt.fiscal_year = p_year)
    AND (p_search IS NULL OR e.name ILIKE '%' || LEFT(p_search, 100) || '%')
  GROUP BY bt.entity_id, bt.entity_slug, e.name, e.cif
  ORDER BY SUM(bt.executed_amount) DESC
  LIMIT p_limit OFFSET p_offset;
$$;

GRANT EXECUTE ON FUNCTION get_budget_top_entities(INTEGER, INTEGER, INTEGER, TEXT) TO anon, authenticated;
