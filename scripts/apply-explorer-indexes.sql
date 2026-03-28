-- Explorer performance indexes — MUST be applied manually, NOT via supabase migration up
-- CONCURRENTLY cannot run inside a transaction block; migration up wraps in a transaction.
--
-- Apply to local DB (one -c per index):
--   docker exec supabase_db_Menjometre psql -U postgres \
--     -c "CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_grants_explorer_dept_year ON public.grants (department, grant_year DESC, id) INCLUDE (amount) WHERE superseded IS NOT TRUE" \
--     -c "CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_grants_explorer_finalitat_year ON public.grants (finalitat_rais, grant_year DESC, id) WHERE superseded IS NOT TRUE AND finalitat_rais IS NOT NULL" \
--     -c "CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_contracts_explorer_cpv ON public.contracts (cpv_code, contract_year DESC, id) WHERE superseded IS NOT TRUE"
--
-- Apply to production (SET statement_timeout must be a separate -c from CONCURRENTLY):
--   psql "$PROD_URL" -c "SET statement_timeout = 0" -c "CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_grants_explorer_dept_year ..."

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
