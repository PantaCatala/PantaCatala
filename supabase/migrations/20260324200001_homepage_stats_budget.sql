-- P1 Fix: Update homepage_stats_mv and get_homepage_stats() to include budget transfers
-- This captures the manually-applied changes into a versioned migration

-- Recreate matview with budget transfer columns
DROP MATERIALIZED VIEW IF EXISTS homepage_stats_mv;

CREATE MATERIALIZED VIEW homepage_stats_mv AS
SELECT
  COALESCE(SUM(total_amount), 0::NUMERIC) AS total_amount,
  COUNT(*) FILTER (WHERE is_anonymized = false AND is_person = false) AS entity_count,
  COALESCE(SUM(total_grants), 0::BIGINT) AS grant_count,
  COALESCE(SUM(total_contract_amount), 0::NUMERIC) AS contract_amount,
  COALESCE(SUM(total_contracts), 0::BIGINT) AS contract_count,
  COUNT(*) FILTER (WHERE is_anonymized = false AND is_person = false AND total_contracts > 0) AS contractor_count,
  COALESCE(SUM(total_budget_transfers), 0::NUMERIC) AS budget_transfer_amount,
  COUNT(*) FILTER (WHERE is_anonymized = false AND is_person = false AND total_budget_transfers > 0::NUMERIC) AS budget_transfer_entity_count
FROM entities
WHERE total_grants > 0 OR total_contracts > 0 OR total_budget_transfers > 0::NUMERIC;

CREATE UNIQUE INDEX homepage_stats_mv_expr_idx ON homepage_stats_mv ((1));

-- Recreate get_homepage_stats() to include budget fields
CREATE OR REPLACE FUNCTION get_homepage_stats()
RETURNS TABLE(
  total_amount NUMERIC,
  entity_count BIGINT,
  grant_count BIGINT,
  person_count BIGINT,
  person_amount NUMERIC,
  recent_amount NUMERIC,
  recent_grant_count BIGINT,
  recent_first_year INT,
  recent_last_year INT,
  contract_amount NUMERIC,
  contract_count BIGINT,
  contractor_count BIGINT,
  budget_transfer_amount NUMERIC,
  budget_transfer_entity_count BIGINT
)
LANGUAGE sql STABLE AS $$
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
    r.last_year::INT AS recent_last_year,
    h.contract_amount, h.contract_count, h.contractor_count,
    h.budget_transfer_amount, h.budget_transfer_entity_count
  FROM homepage_stats_mv h, person_stats_mv p, recent r;
$$;

GRANT EXECUTE ON FUNCTION get_homepage_stats() TO anon, authenticated;

-- Rollback:
-- DROP FUNCTION IF EXISTS get_homepage_stats();
-- DROP MATERIALIZED VIEW IF EXISTS homepage_stats_mv;
-- Then re-apply the previous version from 20260314100002_contracts_ranking.sql
