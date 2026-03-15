-- RPC: get contract yearly totals, optionally filtered by contract_type
CREATE OR REPLACE FUNCTION get_contract_yearly_totals(p_contract_type TEXT DEFAULT NULL)
RETURNS TABLE(year INT, contract_amount NUMERIC)
LANGUAGE sql STABLE SECURITY DEFINER
AS $$
  SELECT
    c.contract_year AS year,
    SUM(c.amount) AS contract_amount
  FROM contracts c
  WHERE c.superseded IS NOT TRUE
    AND c.contract_year IS NOT NULL
    AND (p_contract_type IS NULL OR c.contract_type = p_contract_type)
  GROUP BY c.contract_year
  ORDER BY c.contract_year;
$$;

GRANT EXECUTE ON FUNCTION get_contract_yearly_totals(TEXT) TO anon, authenticated;
