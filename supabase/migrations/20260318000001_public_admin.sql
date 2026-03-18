-- Add is_public_admin column to entities
ALTER TABLE entities ADD COLUMN IF NOT EXISTS is_public_admin BOOLEAN DEFAULT false;

-- Classify public administrations by CIF prefix and name patterns
UPDATE entities SET is_public_admin = TRUE
WHERE (cif IS NOT NULL AND LEFT(cif, 1) IN ('P', 'Q', 'S'))
   OR UPPER(name) LIKE '%AJUNTAMENT%'
   OR UPPER(name) LIKE '%DIPUTACI%'
   OR UPPER(name) LIKE '%GENERALITAT%'
   OR UPPER(name) LIKE '%CONSELL COMARCAL%'
   OR UPPER(name) LIKE '%MANCOMUNITAT%'
   OR UPPER(name) LIKE '%CONSORCI %'
   OR UPPER(name) LIKE '%UNIVERSITAT %'
   OR UPPER(name) LIKE '%ORGANISME AUTONOM%';

-- Partial index for fast filtering
CREATE INDEX IF NOT EXISTS idx_entities_is_public_admin
  ON entities(is_public_admin) WHERE is_public_admin = true;
