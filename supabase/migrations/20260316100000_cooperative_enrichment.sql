-- Cooperative enrichment columns
ALTER TABLE entities ADD COLUMN IF NOT EXISTS is_cooperative BOOLEAN DEFAULT false;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS cooperative_class TEXT;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS cooperative_ccae TEXT;

-- Compensation name resolution columns
ALTER TABLE executive_compensations ADD COLUMN IF NOT EXISTS person_name_source TEXT;
ALTER TABLE executive_compensations ADD COLUMN IF NOT EXISTS person_name_confidence TEXT;
ALTER TABLE executive_compensations ADD COLUMN IF NOT EXISTS person_name_snapshot_date DATE;
