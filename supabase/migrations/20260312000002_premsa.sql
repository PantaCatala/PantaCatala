-- Entity-level
ALTER TABLE entities ADD COLUMN IF NOT EXISTS is_premsa BOOLEAN DEFAULT false;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS premsa_amount DECIMAL(15,2) DEFAULT 0;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS premsa_grant_count INTEGER DEFAULT 0;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS premsa_pct DECIMAL(5,2) DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_entities_is_premsa ON entities(is_premsa) WHERE is_premsa = true;
CREATE INDEX IF NOT EXISTS idx_entities_premsa_amount ON entities(premsa_amount DESC);

-- Grant-level
ALTER TABLE grants ADD COLUMN IF NOT EXISTS is_premsa BOOLEAN DEFAULT false;
CREATE INDEX IF NOT EXISTS idx_grants_is_premsa ON grants(is_premsa) WHERE is_premsa = true;
