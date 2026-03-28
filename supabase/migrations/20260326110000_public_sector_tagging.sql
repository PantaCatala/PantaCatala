-- Migration: Public sector entity tagging
-- Phase 2 of open-data-procurement-integrity feature
-- Adds is_public_sector + public_sector_type columns from SODA dataset kxrz-cgci (474 records).
--
-- is_public_sector = authoritative flag from official registry (vs is_public_admin = heuristic).
-- Both columns coexist: is_public_admin remains for backward compat.

ALTER TABLE entities
  ADD COLUMN IF NOT EXISTS is_public_sector  BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS public_sector_type TEXT;

-- Index: fast filter for public sector entities in ranking pages
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_entities_public_sector
  ON entities (total_public_funds DESC)
  WHERE is_public_sector = TRUE AND is_anonymized = FALSE;
