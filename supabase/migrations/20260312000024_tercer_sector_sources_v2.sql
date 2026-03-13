-- Add columns for authoritative Tercer Sector classification sources
ALTER TABLE entities ADD COLUMN IF NOT EXISTS tercer_sector_source TEXT;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS tercer_sector_classification TEXT;

-- Index for filtering by source
CREATE INDEX IF NOT EXISTS idx_entities_tercer_sector_source ON entities (tercer_sector_source) WHERE tercer_sector_source IS NOT NULL;
