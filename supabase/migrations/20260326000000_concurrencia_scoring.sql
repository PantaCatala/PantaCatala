-- Migration: Add Concurrència scoring component columns
-- Date: 2026-03-26
-- Purpose: 5th conditional scoring component measuring market competition
-- in public contract awards (COMPETITIVE / NON-COMPETITIVE / UNKNOWN)
-- Aligns with EC Single Market Scoreboard and OCDS Red Flags standards.

-- New scoring columns
ALTER TABLE entities ADD COLUMN IF NOT EXISTS score_concurrencia NUMERIC(5,2);
ALTER TABLE entities ADD COLUMN IF NOT EXISTS idx_market_competition NUMERIC(5,2);

-- Production index for ranking page queries (3s statement_timeout on prod)
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_entities_menjometre_score
ON entities (menjometre_score DESC)
WHERE menjometre_score IS NOT NULL AND menjometre_score > 0;
