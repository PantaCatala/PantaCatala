-- Phase 1: Contract ranking support + URL localization prep
-- New entity columns for contract ranking display

-- Primary organ (most frequent contracting organ per entity)
ALTER TABLE entities ADD COLUMN IF NOT EXISTS primary_organ TEXT;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS primary_contract_type TEXT;

-- Contract risk score columns (Phase 6: Procurement Risk Index)
ALTER TABLE entities ADD COLUMN IF NOT EXISTS contract_risk_score DECIMAL(5,2) DEFAULT 0;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS score_contract_sole_source DECIMAL(5,2) DEFAULT 0;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS score_contract_concentration DECIMAL(5,2) DEFAULT 0;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS score_contract_fragmentation DECIMAL(5,2) DEFAULT 0;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS score_contract_benford DECIMAL(5,2) DEFAULT 0;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS score_contract_recurrence DECIMAL(5,2) DEFAULT 0;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS score_contract_procedure DECIMAL(5,2) DEFAULT 0;

-- Index for contract ranking queries (entities with contracts, sorted by amount)
CREATE INDEX IF NOT EXISTS idx_entities_contract_amount
  ON entities(total_contract_amount DESC)
  WHERE total_contracts > 0;

-- Index for contract risk score ranking
CREATE INDEX IF NOT EXISTS idx_entities_contract_risk
  ON entities(contract_risk_score DESC)
  WHERE contract_risk_score > 0;

-- Update homepage_stats_mv to include contract stats
DROP MATERIALIZED VIEW IF EXISTS homepage_stats_mv;
CREATE MATERIALIZED VIEW homepage_stats_mv AS
SELECT
  COALESCE(SUM(total_amount) FILTER (WHERE is_anonymized = FALSE AND is_person = FALSE), 0)::NUMERIC AS total_amount,
  COUNT(*) FILTER (WHERE is_anonymized = FALSE AND is_person = FALSE)::BIGINT AS entity_count,
  COALESCE(SUM(total_grants), 0)::BIGINT AS grant_count,
  COALESCE(SUM(total_contract_amount) FILTER (WHERE is_anonymized = FALSE AND is_person = FALSE), 0)::NUMERIC AS contract_amount,
  COALESCE(SUM(total_contracts) FILTER (WHERE is_anonymized = FALSE AND is_person = FALSE), 0)::BIGINT AS contract_count,
  COUNT(*) FILTER (WHERE is_anonymized = FALSE AND is_person = FALSE AND total_contracts > 0)::BIGINT AS contractor_count
FROM entities
WHERE total_grants > 0 OR total_contracts > 0;

CREATE UNIQUE INDEX ON homepage_stats_mv (total_amount);

-- Update homepage stats RPC to include contract data
DROP FUNCTION IF EXISTS get_homepage_stats();
CREATE OR REPLACE FUNCTION get_homepage_stats()
RETURNS TABLE(
  total_amount NUMERIC, entity_count BIGINT, grant_count BIGINT,
  person_count BIGINT, person_amount NUMERIC,
  recent_amount NUMERIC, recent_grant_count BIGINT,
  recent_first_year INT, recent_last_year INT,
  contract_amount NUMERIC, contract_count BIGINT, contractor_count BIGINT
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
    r.last_year::INT AS recent_last_year,
    h.contract_amount, h.contract_count, h.contractor_count
  FROM homepage_stats_mv h, person_stats_mv p, recent r;
$$ LANGUAGE sql SECURITY DEFINER STABLE;

GRANT EXECUTE ON FUNCTION get_homepage_stats() TO anon, authenticated;

-- Refresh matview
REFRESH MATERIALIZED VIEW homepage_stats_mv;
