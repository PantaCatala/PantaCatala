-- RPC: total executed budget for a given fiscal year
CREATE OR REPLACE FUNCTION get_budget_year_total(p_year integer)
RETURNS numeric LANGUAGE sql STABLE AS $$
  SELECT COALESCE(SUM(executed_amount), 0)::numeric
  FROM budget_transfers WHERE fiscal_year = p_year;
$$;
