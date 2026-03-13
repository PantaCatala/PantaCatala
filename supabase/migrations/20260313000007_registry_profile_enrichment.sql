-- Registry profile enrichment: store official Registre d'Entitats data
-- Source: SODA dataset y6fz-g3ff (analisi.transparenciacatalunya.cat)

ALTER TABLE entities ADD COLUMN IF NOT EXISTS registry_finalitats TEXT;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS registry_fundadors TEXT;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS registry_tipus_entitat TEXT;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS registry_phone TEXT;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS registry_address TEXT;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS registry_municipality TEXT;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS registry_postal_code TEXT;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS registry_province TEXT;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS registry_comarca TEXT;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS registry_num_inscripcio TEXT;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS registry_enriched_at TIMESTAMPTZ;
