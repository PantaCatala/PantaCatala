-- RAISC dataset support (16.8M Catalan grants records)
-- Adds RAISC-specific columns to grants and entities, plus territorial mapping table.

-- New grants columns for RAISC data
ALTER TABLE grants ADD COLUMN IF NOT EXISTS raisc_clau TEXT;
ALTER TABLE grants ADD COLUMN IF NOT EXISTS raisc_code TEXT;
ALTER TABLE grants ADD COLUMN IF NOT EXISTS beneficiary_type_code TEXT;
ALTER TABLE grants ADD COLUMN IF NOT EXISTS instrument_type TEXT;
ALTER TABLE grants ADD COLUMN IF NOT EXISTS finalitat_rais TEXT;
ALTER TABLE grants ADD COLUMN IF NOT EXISTS finalitat_publica TEXT;
ALTER TABLE grants ADD COLUMN IF NOT EXISTS administracio TEXT;
ALTER TABLE grants ADD COLUMN IF NOT EXISTS superseded BOOLEAN DEFAULT FALSE;

-- New entity columns for geographic + classification enrichment
ALTER TABLE entities ADD COLUMN IF NOT EXISTS comarca_code TEXT;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS province_code TEXT;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS beneficiary_type TEXT;

-- Drop the old BDNS dedup index that conflicts with RAISC granular data
-- (multiple RAISC rows share same entity_slug + bdns_code + amount + department)
DROP INDEX IF EXISTS idx_grants_dedup;
CREATE UNIQUE INDEX idx_grants_dedup ON grants(entity_slug, bdns_code, amount, department)
  WHERE bdns_code IS NOT NULL AND raisc_clau IS NULL;

-- Indexes for RAISC dedup and queries
CREATE UNIQUE INDEX IF NOT EXISTS idx_grants_raisc_clau ON grants(raisc_clau);
CREATE INDEX IF NOT EXISTS idx_grants_beneficiary_type ON grants(beneficiary_type_code);
CREATE INDEX IF NOT EXISTS idx_grants_entity_slug_year ON grants(entity_slug, grant_year);
CREATE INDEX IF NOT EXISTS idx_grants_superseded ON grants(superseded) WHERE superseded = TRUE;
CREATE INDEX IF NOT EXISTS idx_grants_finalitat_rais ON grants(finalitat_rais);

-- Territorial mapping table (comarca code → name/province)
CREATE TABLE IF NOT EXISTS territorial_mapping (
  codi_territorial TEXT PRIMARY KEY,
  comarca_code TEXT NOT NULL,
  province_code TEXT NOT NULL,
  comarca_name TEXT NOT NULL,
  province_name TEXT NOT NULL
);

-- Bulk grant insert function with ON CONFLICT DO NOTHING
-- PostgREST .insert() doesn't support ON CONFLICT for partial unique indexes,
-- so we use an RPC function instead.
CREATE OR REPLACE FUNCTION bulk_insert_grants(grants JSONB)
RETURNS INTEGER AS $$
DECLARE
  inserted INTEGER := 0;
  g JSONB;
BEGIN
  FOR g IN SELECT * FROM jsonb_array_elements(grants)
  LOOP
    INSERT INTO grants (
      entity_slug, entity_id, cif, amount, department, sub_purpose, purpose,
      grant_year, grant_date, bdns_code, convocatoria, source_dataset,
      raisc_clau, raisc_code, beneficiary_type_code, instrument_type,
      finalitat_rais, finalitat_publica, administracio
    ) VALUES (
      g->>'entity_slug', (g->>'entity_id')::UUID, g->>'cif',
      (g->>'amount')::DECIMAL, g->>'department', g->>'sub_purpose', g->>'purpose',
      (g->>'grant_year')::INTEGER, (g->>'grant_date')::DATE, g->>'bdns_code',
      g->>'convocatoria', g->>'source_dataset',
      g->>'raisc_clau', g->>'raisc_code', g->>'beneficiary_type_code',
      g->>'instrument_type', g->>'finalitat_rais', g->>'finalitat_publica',
      g->>'administracio'
    )
    ON CONFLICT DO NOTHING;

    IF FOUND THEN inserted := inserted + 1; END IF;
  END LOOP;

  RETURN inserted;
END;
$$ LANGUAGE plpgsql;
