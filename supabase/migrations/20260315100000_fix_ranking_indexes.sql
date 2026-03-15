-- supabase:no-transaction
-- Fix PostgREST query timeouts on grant ranking pages
-- The old idx_entities_ranking used WHERE (total_grants > 0) which doesn't match
-- the actual queries that filter on (total_amount > 0 AND is_anonymized = false AND is_person = false)

-- Homepage topEntities + subvencions ranking
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_entities_grant_ranking_v2
ON entities (total_amount DESC)
WHERE total_amount > 0 AND is_anonymized = false AND is_person = false;

-- Subvencions with count=exact (adds total_grants > 0 condition)
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_entities_subv_ranking
ON entities (total_amount DESC)
WHERE total_grants > 0 AND total_amount > 0 AND is_anonymized = false AND is_person = false;

-- Contracts ranking + count=exact
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_entities_contract_ranking_v2
ON entities (total_contract_amount DESC)
WHERE total_contracts > 0 AND is_anonymized = false;

-- Homepage topContractors (total_contract_amount > 0 with is_person filter)
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_entities_contract_amount_v2
ON entities (total_contract_amount DESC)
WHERE total_contract_amount > 0 AND is_anonymized = false AND is_person = false;

-- Homepage fragmentation ranking (was timing out at 22s without index)
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_entities_fragmentation
ON entities (fragmentation_count DESC)
WHERE fragmentation_count >= 5 AND total_contracts >= 10 AND is_anonymized = false AND is_person = false;

-- Contract yearly aggregation covering index (index-only scan for get_contract_yearly_totals RPC)
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_contracts_yearly_agg
ON contracts (contract_year) INCLUDE (amount)
WHERE superseded IS NOT TRUE AND contract_year IS NOT NULL;

-- Contract yearly aggregation by type (for contract type tab filtering)
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_contracts_yearly_type_agg
ON contracts (contract_type, contract_year) INCLUDE (amount)
WHERE superseded IS NOT TRUE AND contract_year IS NOT NULL;

-- Contract type filter on ranking page (/contractes?type=obres etc.)
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_entities_contract_type_ranking
ON entities (primary_contract_type, total_contract_amount DESC)
WHERE total_contracts > 0 AND is_anonymized = false;

-- Drop old indexes that don't match actual queries
DROP INDEX IF EXISTS idx_entities_ranking;
DROP INDEX IF EXISTS idx_entities_contract_amount;
