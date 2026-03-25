-- ICF Credits Separation
-- Separate returnable credits (préstecs) from grants (subvencions).
-- Credits from ICF are loans that get returned, not public subsidies.
-- Affects ~1,700 entities and ~962M EUR.

-- 1. Flag column on grants
ALTER TABLE grants ADD COLUMN IF NOT EXISTS is_credit BOOLEAN NOT NULL DEFAULT false;

-- 2. Backfill RAISC credits (finalitat_rais = 'CRÈDIT OFICIAL I SUPORT FINANCER')
UPDATE grants SET is_credit = true
WHERE finalitat_rais = 'CRÈDIT OFICIAL I SUPORT FINANCER'
  AND superseded IS NOT TRUE;

-- 3. Backfill BDNS ICF credits (department matches ICF pattern)
UPDATE grants SET is_credit = true
WHERE department ILIKE '%INSTITUT CATAL%FINANCES%'
  AND superseded IS NOT TRUE
  AND is_credit = false;

-- 4. Credit columns on entities
ALTER TABLE entities ADD COLUMN IF NOT EXISTS total_credit_amount NUMERIC(14,2) NOT NULL DEFAULT 0;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS total_credits INTEGER NOT NULL DEFAULT 0;

-- 5. Partial indexes for fast filtering
CREATE INDEX IF NOT EXISTS idx_grants_is_credit ON grants (entity_id) WHERE is_credit = true;
CREATE INDEX IF NOT EXISTS idx_grants_not_credit ON grants (entity_id) WHERE is_credit IS NOT TRUE AND superseded IS NOT TRUE;

-- 6. Credit columns on entity_yearly_stats
ALTER TABLE entity_yearly_stats ADD COLUMN IF NOT EXISTS credit_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE entity_yearly_stats ADD COLUMN IF NOT EXISTS credit_amount NUMERIC(14,2) NOT NULL DEFAULT 0;

-- NOTE: bulk_insert_grants RPC NOT modified here (done separately to avoid overwriting v3.1 changes)
