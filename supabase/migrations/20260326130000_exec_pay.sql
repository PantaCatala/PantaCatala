-- Migration: Executive pay integration (SODA ut3h-wvbc)
-- Phase 4 of open-data-procurement-integrity feature
--
-- Two distinct datasets coexist in the schema:
--   executive_compensations: dataset 62n8-i8x7 (public sector directors, source='soda_retribucions')
--   entity_exec_pay: dataset ut3h-wvbc (subsidy recipient directors, source='soda_subvencions')
-- Different populations, different matching strategy, separate tables avoids JOIN confusion.
--
-- GDPR FIX: drop get_executive_compensations (returns person_name to anon role).
-- Replaced by get_executive_compensations_grouped which omits names.
-- person_name intentionally excluded — GDPR/LOPDGDD.

-- ─── 1. Fix GDPR violation: drop RPC that leaks person_name to anon ───────────
-- get_executive_compensations_grouped is the safe, name-free alternative.

DROP FUNCTION IF EXISTS public.get_executive_compensations(uuid);

-- ─── 2. entity_exec_pay table (ut3h-wvbc — subsidy recipient directors) ───────
-- NO person_name column — GDPR/LOPDGDD.

CREATE TABLE IF NOT EXISTS entity_exec_pay (
  id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  entity_id      UUID NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
  entity_slug    TEXT NOT NULL,
  source_name    TEXT NOT NULL,   -- entity name as it appears in dataset
  position       TEXT,
  annual_salary  NUMERIC(12,2),
  grant_purpose  TEXT,
  granting_unit  TEXT,
  matched_by     TEXT NOT NULL DEFAULT 'name',  -- 'name' | 'cif'
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_exec_pay_entity
  ON entity_exec_pay(entity_id);

-- ─── 3. RLS — mandatory for all new tables ────────────────────────────────────
ALTER TABLE entity_exec_pay ENABLE ROW LEVEL SECURITY;
ALTER TABLE entity_exec_pay FORCE ROW LEVEL SECURITY;

CREATE POLICY exec_pay_select_public ON entity_exec_pay
  FOR SELECT TO anon, authenticated
  USING (true);

CREATE POLICY exec_pay_all_service ON entity_exec_pay
  FOR ALL TO service_role
  USING (true) WITH CHECK (true);

-- ─── 4. Aggregate columns on entities (ONE ALTER TABLE = one lock) ────────────
ALTER TABLE entities
  ADD COLUMN IF NOT EXISTS exec_pay_total  NUMERIC(14,2),
  ADD COLUMN IF NOT EXISTS exec_pay_count  INTEGER DEFAULT 0;

-- exec_pay_to_funds_pct is NOT stored — compute at display time:
--   exec_pay_total / NULLIF(total_public_funds, 0) * 100
-- Avoids a third percentage column with a different denominator than exec_comp_to_* columns.
