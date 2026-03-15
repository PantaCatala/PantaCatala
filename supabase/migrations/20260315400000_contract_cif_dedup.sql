-- Replace slug-based unique index with two-tier CIF/slug dedup
-- Fixes 347K duplicate contracts caused by name variants (same CIF, different slug)

-- Drop old slug-only constraint
DROP INDEX IF EXISTS uq_contract_expedient;

-- Primary dedup: CIF-based (covers ~85.5% of contracts)
CREATE UNIQUE INDEX uq_contract_cif_expedient
  ON contracts(codi_expedient, cif, lot_number)
  WHERE codi_expedient IS NOT NULL AND cif IS NOT NULL AND cif != '';

-- Fallback dedup: slug-based for no-CIF contracts only (~14.5%)
CREATE UNIQUE INDEX uq_contract_slug_expedient
  ON contracts(codi_expedient, entity_slug, lot_number)
  WHERE codi_expedient IS NOT NULL AND (cif IS NULL OR cif = '');
