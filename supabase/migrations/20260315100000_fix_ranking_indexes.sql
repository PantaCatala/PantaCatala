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

-- Drop old indexes that don't match actual queries
DROP INDEX IF EXISTS idx_entities_ranking;
DROP INDEX IF EXISTS idx_entities_contract_amount;
