-- Add is_institutional flag to entity_connections
-- Marks connections where the shared person is a known politician
-- This helps distinguish institutional appointments from private business ties

BEGIN;

-- 1. Add column (metadata-only on PG15, instant)
ALTER TABLE entity_connections
  ADD COLUMN IF NOT EXISTS is_institutional BOOLEAN DEFAULT FALSE;

-- 2. Backfill: match detail against politicians.name_normalized
-- Both entity_connections.detail and politicians.name_normalized use the same
-- JS normalizeName() function, which strips diacritics, uppercases, and removes
-- standalone "I" particles. Direct equality is correct and fast.
UPDATE entity_connections ec
SET is_institutional = TRUE
WHERE ec.connection_type IN ('shared_person', 'borme_shared_admin')
AND EXISTS (
  SELECT 1 FROM politicians p
  WHERE p.name_normalized = ec.detail
);

COMMIT;
