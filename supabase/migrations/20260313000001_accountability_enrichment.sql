-- Accountability enrichment columns for entities
ALTER TABLE entities ADD COLUMN IF NOT EXISTS files_accounts BOOLEAN;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS latest_account_year SMALLINT;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS in_official_registry BOOLEAN;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS grant_dependency_pct NUMERIC(5,2);
ALTER TABLE entities ADD COLUMN IF NOT EXISTS registry_id_entitat TEXT;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS account_years SMALLINT[];
ALTER TABLE entities ADD COLUMN IF NOT EXISTS accountability_source TEXT;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS accountability_updated_at TIMESTAMPTZ;
