-- Add Wikidata Q-ID as golden identity key for politicians
ALTER TABLE politicians ADD COLUMN IF NOT EXISTS wikidata_qid TEXT;
CREATE INDEX IF NOT EXISTS idx_politicians_wikidata ON politicians(wikidata_qid)
  WHERE wikidata_qid IS NOT NULL;

-- Comment for documentation
COMMENT ON COLUMN politicians.wikidata_qid IS 'Wikidata entity Q-ID (e.g. Q5765421 for Salvador Illa). Golden key for cross-source identity resolution.';
