-- Add is_partit_sindicat flag to entities
ALTER TABLE entities ADD COLUMN IF NOT EXISTS is_partit_sindicat BOOLEAN DEFAULT false;
CREATE INDEX IF NOT EXISTS idx_entities_is_partit_sindicat
  ON entities(is_partit_sindicat) WHERE is_partit_sindicat = true;
