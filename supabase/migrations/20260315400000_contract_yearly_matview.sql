-- Materialized view for contract yearly totals (replaces 1.7M row scan with ~40 row lookup)
CREATE MATERIALIZED VIEW contract_yearly_stats_mv AS
SELECT
  contract_year AS year,
  COALESCE(contract_type, 'Altres') AS contract_type,
  SUM(amount) AS total_amount,
  COUNT(*) AS total_contracts
FROM contracts
WHERE superseded IS NOT TRUE
  AND contract_year IS NOT NULL
GROUP BY contract_year, COALESCE(contract_type, 'Altres');

-- Required for REFRESH CONCURRENTLY
CREATE UNIQUE INDEX ON contract_yearly_stats_mv (year, contract_type);

-- Update RPC to query matview instead of scanning contracts table
CREATE OR REPLACE FUNCTION get_contract_yearly_totals(p_contract_type TEXT DEFAULT NULL)
RETURNS TABLE(year INT, contract_amount NUMERIC)
LANGUAGE sql STABLE SECURITY DEFINER
AS $$
  SELECT mv.year, SUM(mv.total_amount) AS contract_amount
  FROM contract_yearly_stats_mv mv
  WHERE (p_contract_type IS NULL OR mv.contract_type = p_contract_type)
  GROUP BY mv.year
  ORDER BY mv.year;
$$;

GRANT EXECUTE ON FUNCTION get_contract_yearly_totals(TEXT) TO anon, authenticated;
