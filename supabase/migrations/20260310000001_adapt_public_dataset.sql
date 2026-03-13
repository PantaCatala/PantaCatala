-- Adapt schema for public dataset (5ecc-5xv6 Concessions MRR)
-- The restricted s9xt-n979 dataset requires GICAR auth (Generalitat staff only)
-- The public dataset uses entity names instead of CIF as primary identifier

-- Add slug column for entity deduplication by normalized name
ALTER TABLE entities ADD COLUMN IF NOT EXISTS slug TEXT;

-- Make CIF optional (public dataset doesn't have it)
ALTER TABLE entities ALTER COLUMN cif DROP NOT NULL;

-- Make CIF nullable-unique (allow multiple NULLs)
ALTER TABLE entities DROP CONSTRAINT IF EXISTS entities_cif_key;
CREATE UNIQUE INDEX idx_entities_cif_unique ON entities(cif) WHERE cif IS NOT NULL;

-- Add unique constraint on slug for upsert support
ALTER TABLE entities ADD CONSTRAINT entities_slug_key UNIQUE (slug);

-- Add municipality and comarca to entities for geographic analysis
ALTER TABLE entities ADD COLUMN IF NOT EXISTS municipality TEXT;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS comarca TEXT;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS vegueria TEXT;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS category_level_0 TEXT;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS category_level_1 TEXT;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS category_level_2 TEXT;

-- Make grants.cif optional
ALTER TABLE grants ALTER COLUMN cif DROP NOT NULL;

-- Add source_dataset to grants for tracking which dataset it came from
ALTER TABLE grants ADD COLUMN IF NOT EXISTS source_dataset TEXT DEFAULT 'mrr_concessions';

-- Add entity_slug for linking grants to entities when CIF is unavailable
ALTER TABLE grants ADD COLUMN IF NOT EXISTS entity_slug TEXT;
CREATE INDEX IF NOT EXISTS idx_grants_entity_slug ON grants(entity_slug);

-- Update dedup index to work with entity_slug + bdns_code
DROP INDEX IF EXISTS idx_grants_dedup;
CREATE UNIQUE INDEX idx_grants_dedup ON grants(entity_slug, bdns_code, amount, department)
  WHERE bdns_code IS NOT NULL;

-- Add name trigram index on slug too
CREATE INDEX IF NOT EXISTS idx_entities_slug_trgm ON entities USING GIN (slug gin_trgm_ops);
