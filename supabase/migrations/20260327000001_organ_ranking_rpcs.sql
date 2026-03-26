-- Migration: RPCs for organ ranking search/filter
-- Date: 2026-03-27
-- Reads from materialized views (avoids 3s timeout on production)

-- Search/filter/paginate organ ranking
-- SECURITY DEFINER + SET statement_timeout per docs/solutions/supabase-rpc-timeout-matviews.md
DROP FUNCTION IF EXISTS search_organ_ranking(TEXT, TEXT, TEXT, TEXT, INT, INT);

CREATE OR REPLACE FUNCTION search_organ_ranking(
  p_search TEXT DEFAULT NULL,
  p_semaphore TEXT DEFAULT NULL,
  p_sort TEXT DEFAULT 'total_amount',
  p_order TEXT DEFAULT 'desc',
  p_limit INT DEFAULT 50,
  p_offset INT DEFAULT 0
) RETURNS TABLE(
  organ TEXT,
  total_contracts BIGINT,
  total_amount NUMERIC,
  entity_count BIGINT,
  pct_menor NUMERIC,
  pct_sole_bidder NUMERIC,
  pct_competitive NUMERIC,
  pct_top5 NUMERIC,
  ec_semaphore TEXT,
  yearly_data JSONB,
  total_count BIGINT
) LANGUAGE sql STABLE SECURITY DEFINER
SET statement_timeout = '10s'
AS $$
  WITH filtered AS (
    SELECT o.*, s.yearly_data
    FROM organ_concurrency_mv o
    LEFT JOIN organ_sparkline_mv s ON s.organ = o.organ
    WHERE (p_search IS NULL OR o.organ ILIKE '%' || p_search || '%')
      AND (p_semaphore IS NULL OR o.ec_semaphore = p_semaphore)
  )
  SELECT
    f.organ, f.total_contracts, f.total_amount, f.entity_count,
    f.pct_menor, f.pct_sole_bidder, f.pct_competitive, f.pct_top5,
    f.ec_semaphore, f.yearly_data,
    COUNT(*) OVER () AS total_count
  FROM filtered f
  ORDER BY
    CASE WHEN p_sort = 'total_amount' AND p_order = 'desc' THEN f.total_amount END DESC NULLS LAST,
    CASE WHEN p_sort = 'total_amount' AND p_order = 'asc' THEN f.total_amount END ASC NULLS LAST,
    CASE WHEN p_sort = 'pct_menor' AND p_order = 'desc' THEN f.pct_menor END DESC NULLS LAST,
    CASE WHEN p_sort = 'pct_menor' AND p_order = 'asc' THEN f.pct_menor END ASC NULLS LAST,
    CASE WHEN p_sort = 'pct_sole_bidder' AND p_order = 'desc' THEN f.pct_sole_bidder END DESC NULLS LAST,
    CASE WHEN p_sort = 'pct_sole_bidder' AND p_order = 'asc' THEN f.pct_sole_bidder END ASC NULLS LAST,
    CASE WHEN p_sort = 'pct_competitive' AND p_order = 'desc' THEN f.pct_competitive END DESC NULLS LAST,
    CASE WHEN p_sort = 'pct_competitive' AND p_order = 'asc' THEN f.pct_competitive END ASC NULLS LAST,
    CASE WHEN p_sort = 'total_contracts' AND p_order = 'desc' THEN f.total_contracts END DESC NULLS LAST,
    CASE WHEN p_sort = 'total_contracts' AND p_order = 'asc' THEN f.total_contracts END ASC NULLS LAST,
    CASE WHEN p_sort = 'pct_top5' AND p_order = 'desc' THEN f.pct_top5 END DESC NULLS LAST,
    CASE WHEN p_sort = 'pct_top5' AND p_order = 'asc' THEN f.pct_top5 END ASC NULLS LAST,
    f.total_amount DESC
  LIMIT p_limit OFFSET p_offset;
$$;

-- Global stats for the "Qui atorga" hero section
DROP FUNCTION IF EXISTS get_organ_global_stats();

CREATE OR REPLACE FUNCTION get_organ_global_stats()
RETURNS TABLE(
  total_organs BIGINT,
  total_red BIGINT,
  total_amber BIGINT,
  total_green BIGINT,
  avg_pct_menor NUMERIC,
  total_contract_amount NUMERIC
) LANGUAGE sql STABLE SECURITY DEFINER
SET statement_timeout = '5s'
AS $$
  SELECT
    COUNT(*),
    COUNT(*) FILTER (WHERE ec_semaphore = 'RED'),
    COUNT(*) FILTER (WHERE ec_semaphore = 'AMBER'),
    COUNT(*) FILTER (WHERE ec_semaphore = 'GREEN'),
    ROUND(AVG(pct_menor)::numeric, 1),
    ROUND(SUM(total_amount)::numeric, 0)
  FROM organ_concurrency_mv;
$$;
