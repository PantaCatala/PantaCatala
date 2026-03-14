-- Contract network analysis columns

-- Sole-source tracking
ALTER TABLE entities ADD COLUMN IF NOT EXISTS sole_source_count INTEGER DEFAULT 0;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS sole_source_amount DECIMAL(15,2) DEFAULT 0;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS sole_source_pct DECIMAL(5,2) DEFAULT 0;

-- Fragmentation risk (bid-splitting detection)
ALTER TABLE entities ADD COLUMN IF NOT EXISTS fragmentation_risk DECIMAL(5,2) DEFAULT 0;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS fragmentation_count INTEGER DEFAULT 0;
