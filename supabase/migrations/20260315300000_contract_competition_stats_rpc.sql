-- Dynamic contract competition stats RPC
-- Computes metrics from contracts table instead of relying on stale precomputed values
CREATE OR REPLACE FUNCTION get_contract_competition_stats(
  p_cif TEXT DEFAULT NULL, p_slug TEXT DEFAULT NULL
)
RETURNS TABLE(
  total_contracts BIGINT,
  total_contract_amount NUMERIC,
  sole_source_count BIGINT,
  sole_source_pct NUMERIC,
  fragmentation_count BIGINT,
  first_contract_year INT,
  last_contract_year INT
)
LANGUAGE sql STABLE AS $$
  WITH entity_contracts AS (
    SELECT c.amount, c.procedure_type, c.num_bidders, c.contract_year
    FROM contracts c
    WHERE ((p_cif IS NOT NULL AND c.cif = p_cif)
       OR (p_cif IS NULL AND c.entity_slug = p_slug))
    AND (c.superseded IS NOT TRUE)
  ),
  stats AS (
    SELECT
      COUNT(*) AS total_contracts,
      COALESCE(SUM(amount), 0) AS total_contract_amount,
      COUNT(*) FILTER (WHERE num_bidders = 1
        OR procedure_type = 'Contracte menor'
        OR procedure_type = 'Negociat sense publicitat') AS sole_source_count,
      -- Contracts just below the €15K minor-contract threshold (Spanish LCSP art. 118)
      -- suggest potential bid-splitting to avoid competitive procurement requirements
      COUNT(*) FILTER (WHERE amount BETWEEN 14900 AND 15000) AS fragmentation_count,
      MIN(contract_year) AS first_contract_year,
      MAX(contract_year) AS last_contract_year
    FROM entity_contracts
  )
  SELECT
    s.total_contracts,
    s.total_contract_amount,
    s.sole_source_count,
    CASE WHEN s.total_contracts > 0
      THEN ROUND(s.sole_source_count::DECIMAL / s.total_contracts * 100, 2)
      ELSE 0 END AS sole_source_pct,
    s.fragmentation_count,
    s.first_contract_year,
    s.last_contract_year
  FROM stats s;
$$;

GRANT EXECUTE ON FUNCTION get_contract_competition_stats(TEXT, TEXT) TO anon, authenticated;
