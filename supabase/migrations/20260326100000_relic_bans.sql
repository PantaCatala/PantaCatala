-- Migration: RELIC procurement bans integration
-- Phase 1 of open-data-procurement-integrity feature
-- Adds entity_bans table, ban columns on entities, supporting view and indexes.
--
-- IMPORTANT: NO GENERATED COLUMN for is_active — CURRENT_DATE is STABLE not IMMUTABLE.
-- Use v_entity_bans_active view instead (evaluated at query time).
--
-- Run with: docker exec supabase_db_Menjometre psql -U postgres -f /path/to/migration.sql
-- Or: SET statement_timeout = '0'; before running if on Supabase Cloud.

-- ─── 1. Add ban columns to entities (ONE ALTER TABLE = one lock acquisition) ─

ALTER TABLE entities
  ADD COLUMN IF NOT EXISTS has_active_ban BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS ban_severity   TEXT,
  ADD COLUMN IF NOT EXISTS ban_scope      TEXT;

-- ─── 2. entity_bans table ─────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS entity_bans (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- ON DELETE CASCADE: future CIF dedup migrations delete/merge entities;
  -- entity_bans without cascade would deadlock those migrations.
  entity_id       UUID REFERENCES entities(id) ON DELETE CASCADE,
  entity_slug     TEXT NOT NULL,
  source_name     TEXT NOT NULL,      -- company name as it appears in RELIC
  causa_legal     TEXT,               -- raw LCSP article, e.g. 'art. 71.1.a) LCSP'
  ambit           TEXT,               -- 'Tot el sector públic' or specific authority
  data_inici      DATE,
  data_fi         DATE,               -- NULL = indefinite (open-ended ban)
  data_resolucio  DATE,
  matched_by      TEXT NOT NULL DEFAULT 'name',   -- 'name' | 'manual' | 'cif'
  match_confidence TEXT,              -- 'high' | 'medium' | 'low'
  verified        BOOLEAN NOT NULL DEFAULT FALSE,
  verified_at     TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- FK index (Postgres does NOT create this automatically)
CREATE INDEX IF NOT EXISTS idx_entity_bans_entity
  ON entity_bans(entity_id);

-- Partial index for active bans (broad date range, avoids CURRENT_DATE immutability issue)
CREATE INDEX IF NOT EXISTS idx_entity_bans_active
  ON entity_bans(entity_id)
  WHERE data_fi IS NULL OR data_fi > '2020-01-01';

-- ─── 3. RLS — every new table must have RLS enabled ──────────────────────────
-- Only verified bans are visible to public (anon/authenticated roles).
-- Sync scripts run as service_role and can read/write all rows.

ALTER TABLE entity_bans ENABLE ROW LEVEL SECURITY;
ALTER TABLE entity_bans FORCE ROW LEVEL SECURITY;

CREATE POLICY entity_bans_select_public ON entity_bans
  FOR SELECT TO anon, authenticated
  USING (verified = TRUE);

CREATE POLICY entity_bans_all_service ON entity_bans
  FOR ALL TO service_role
  USING (TRUE) WITH CHECK (TRUE);

-- ─── 4. Active bans view ─────────────────────────────────────────────────────
-- Replaces the GENERATED COLUMN approach (which fails because CURRENT_DATE is STABLE).
-- This view computes is_currently_active at query time — always correct.
-- Includes only verified bans (mirrors the RLS policy for public callers).

CREATE OR REPLACE VIEW v_entity_bans_active AS
SELECT
  *,
  (
    data_inici IS NOT NULL
    AND data_inici <= CURRENT_DATE
    AND (data_fi IS NULL OR data_fi >= CURRENT_DATE)
  ) AS is_currently_active
FROM entity_bans
WHERE verified = TRUE;

-- ─── 5. Composite index for post-ban temporal JOIN ────────────────────────────
-- Without this, the post-ban contracts query does a full entity-contracts scan.
-- Must exist BEFORE any query joins entity_bans x contracts on (entity_id, date).

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_contracts_entity_date
  ON contracts (entity_id, contract_date)
  WHERE superseded IS NOT TRUE;

-- ─── 6. Ranking page partial indexes ─────────────────────────────────────────
-- Must include total_public_funds DESC (the ORDER BY column) inside the predicate.
-- A plain index on has_active_ban alone only helps COUNT queries, not ranked lists.

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_entities_active_ban_ranking
  ON entities (total_public_funds DESC)
  WHERE has_active_ban = TRUE AND is_anonymized = FALSE;
