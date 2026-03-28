-- Explorer performance indexes — applied OUTSIDE a transaction (CONCURRENTLY)
-- DO NOT apply via supabase migration up (wraps in transaction)
-- Apply individually:
--   docker exec supabase_db_Menjometre psql -U postgres -c "CREATE INDEX CONCURRENTLY IF NOT EXISTS ..."

-- Grants explorer: department + year + id (multi-filter queries), INCLUDE amount
-- Replaces idx_grants_department (single-column) for explorer queries
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_grants_explorer_dept_year
  ON public.grants (department, grant_year DESC, id)
  INCLUDE (amount)
  WHERE superseded IS NOT TRUE;

-- Grants explorer: finalitat filter
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_grants_explorer_finalitat_year
  ON public.grants (finalitat_rais, grant_year DESC, id)
  WHERE superseded IS NOT TRUE AND finalitat_rais IS NOT NULL;

-- Contracts CPV filter
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_contracts_explorer_cpv
  ON public.contracts (cpv_code, contract_year DESC, id)
  WHERE superseded IS NOT TRUE;
