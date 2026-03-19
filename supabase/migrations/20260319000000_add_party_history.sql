-- Add party_history JSONB column to track all known party affiliations
ALTER TABLE politicians ADD COLUMN IF NOT EXISTS party_history JSONB;

-- Composite index for party filter + score sorting (API /api/politics?party=X)
CREATE INDEX IF NOT EXISTS idx_politicians_party_score
  ON politicians(party, score_total DESC NULLS LAST) WHERE score_total IS NOT NULL;
