-- Add lot_number to contracts table for proper multi-lot deduplication
-- Previously, the unique index (codi_expedient, entity_slug) collapsed all lots
-- from the same expedient+entity into one row, losing ~143K legitimate lot records.

ALTER TABLE contracts ADD COLUMN IF NOT EXISTS lot_number TEXT NOT NULL DEFAULT '';

-- Recreate unique index including lot_number
DROP INDEX IF EXISTS uq_contract_expedient;
CREATE UNIQUE INDEX uq_contract_expedient
  ON contracts(codi_expedient, entity_slug, lot_number)
  WHERE codi_expedient IS NOT NULL;
