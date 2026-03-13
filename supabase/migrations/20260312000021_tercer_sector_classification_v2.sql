-- Add Tercer Sector classification column
ALTER TABLE entities ADD COLUMN IF NOT EXISTS is_tercer_sector BOOLEAN DEFAULT FALSE;

-- Tercer Sector = JSA entities that are NOT public entities
-- Exclude: CIF prefix P/Q/S (public sector) + known public entity name patterns
UPDATE entities SET is_tercer_sector = TRUE
WHERE beneficiary_type = 'JSA'
  AND cif IS NOT NULL
  AND LEFT(cif, 1) NOT IN ('P', 'Q', 'S')
  AND UPPER(name) NOT LIKE '%AJUNTAMENT%'
  AND UPPER(name) NOT LIKE '%DIPUTACI%'
  AND UPPER(name) NOT LIKE '%CONSELL COMARCAL%'
  AND UPPER(name) NOT LIKE '%MANCOMUNITAT%'
  AND UPPER(name) NOT LIKE '%CONSORCI %'
  AND UPPER(name) NOT LIKE '%UNIVERSITAT %'
  AND UPPER(name) NOT LIKE '%GENERALITAT%'
  AND UPPER(name) NOT LIKE 'INSTITUT %'
  AND UPPER(name) NOT LIKE '%PATRONAT %'
  AND UPPER(name) NOT LIKE '%DEPARTAMENT %'
  AND UPPER(name) NOT LIKE '%ORGANISME AUTONOM%';

-- Populate is_observatory based on name pattern
UPDATE entities SET is_observatory = TRUE
WHERE UPPER(name) LIKE '%OBSERVATORI%';

-- Partial indexes for fast filtering
CREATE INDEX IF NOT EXISTS idx_entities_tercer_sector ON entities (is_tercer_sector) WHERE is_tercer_sector = true;
CREATE INDEX IF NOT EXISTS idx_entities_observatory ON entities (is_observatory) WHERE is_observatory = true;
