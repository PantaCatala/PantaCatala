-- Add BDNS support: track data source in sync log and add index for source_dataset filtering

-- Track which pipeline ran each sync
ALTER TABLE data_sync_log ADD COLUMN IF NOT EXISTS data_source TEXT DEFAULT 'mrr_concessions';

-- Index on grants.source_dataset for filtering by data origin
CREATE INDEX IF NOT EXISTS idx_grants_source_dataset ON grants(source_dataset);

-- Update data_sync_log status check to include 'bdns_concesiones' as valid source
COMMENT ON COLUMN data_sync_log.data_source IS 'Pipeline that produced this sync: mrr_concessions, bdns_concesiones';

-- Relax the dedup index to also handle BDNS records where bdns_code may be a convocatoria number
-- The existing index (entity_slug, bdns_code, amount, department) WHERE bdns_code IS NOT NULL
-- still works for BDNS records since we map numeroConvocatoria → bdns_code.
-- No change needed to the dedup index.
