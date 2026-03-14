-- RPC function: get aggregate yearly totals for grants and contracts
CREATE OR REPLACE FUNCTION get_yearly_totals()
RETURNS TABLE(year INT, grant_amount NUMERIC, contract_amount NUMERIC) AS $$
  SELECT ys.year,
    SUM(ys.total_amount) AS grant_amount,
    SUM(COALESCE(ys.contract_amount, 0)) AS contract_amount
  FROM entity_yearly_stats ys
  GROUP BY ys.year ORDER BY ys.year
$$ LANGUAGE sql SECURITY DEFINER STABLE;
