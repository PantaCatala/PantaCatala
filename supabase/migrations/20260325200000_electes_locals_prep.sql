-- Prepare for electes_locals import:
-- 1. Add party_raw column to preserve original candidature names
-- 2. Update unique index to allow electes_locals source
-- 3. Clean up diputacio_bcn data (will be replaced by electes_locals)

BEGIN;

-- 1. Add party_raw to preserve original candidature names
ALTER TABLE politicians ADD COLUMN IF NOT EXISTS party_raw TEXT;

-- 2. Update unique index to include electes_locals in exclusion list
-- Without this, inserting electes_locals politicians that already exist
-- from other sources would violate the unique constraint
DROP INDEX IF EXISTS idx_politicians_name_unique;
CREATE UNIQUE INDEX idx_politicians_name_unique
  ON politicians (name_normalized)
  WHERE source NOT IN ('diputacio_bcn', 'congreso', 'electes_locals');

-- 3. Backup before deletion (safety net)
CREATE TABLE IF NOT EXISTS _backup_pp_diputacio AS
  SELECT * FROM politician_positions WHERE source = 'diputacio_bcn';
CREATE TABLE IF NOT EXISTS _backup_pol_diputacio AS
  SELECT * FROM politicians WHERE source = 'diputacio_bcn';

-- 4. Delete diputacio_bcn positions (replaced by electes_locals)
DELETE FROM politician_positions WHERE source = 'diputacio_bcn';

-- 5. Delete politicians that ONLY had diputacio_bcn as source
-- (preserve those with positions from other sources)
DELETE FROM politicians p
WHERE p.source = 'diputacio_bcn'
AND NOT EXISTS (
  SELECT 1 FROM politician_positions pp
  WHERE pp.politician_id = p.id AND pp.source != 'diputacio_bcn'
);

COMMIT;
