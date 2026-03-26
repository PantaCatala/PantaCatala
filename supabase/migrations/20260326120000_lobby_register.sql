-- Migration: Lobby register integration
-- Phase 3 of open-data-procurement-integrity feature
-- Adds lobby columns from SODA dataset gwpn-de62 (6,983 records).
--
-- lobby_declared_funds: declared annual activity funds (European number format, stored as numeric)
-- lobby_declared_year: the year of the declaration (for temporal display)
-- lobby_data: raw JSONB for additional fields without schema churn
-- lobby_source: dataset identifier for future auditability

ALTER TABLE entities
  ADD COLUMN IF NOT EXISTS is_lobby              BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS lobby_category        TEXT,
  ADD COLUMN IF NOT EXISTS lobby_declared_funds  NUMERIC,
  ADD COLUMN IF NOT EXISTS lobby_declared_year   SMALLINT,
  ADD COLUMN IF NOT EXISTS lobby_source          TEXT,
  ADD COLUMN IF NOT EXISTS lobby_data            JSONB;

-- Partial index for lobby filter on ranking page
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_entities_lobby
  ON entities (total_public_funds DESC)
  WHERE is_lobby = TRUE AND is_anonymized = FALSE;

-- GIN index for JSONB queries on lobby_data
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_entities_lobby_data
  ON entities USING GIN (lobby_data)
  WHERE lobby_data IS NOT NULL;
