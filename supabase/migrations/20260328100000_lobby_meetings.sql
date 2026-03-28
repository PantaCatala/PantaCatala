-- Migration: 20260328100000_lobby_meetings
--
-- Creates the lobby_meetings table storing meetings between Generalitat officials
-- and interest groups, sourced from dataset hd8k-y28e (Agenda pública amb grups d'interès).
-- ~87,293 records (2016–present), updated weekly.
--
-- Populated by: scripts/sync-soda-lobby-meetings.ts

CREATE TABLE IF NOT EXISTS lobby_meetings (
  id              TEXT PRIMARY KEY,            -- SODA row id (racc-XXXXX-XXXXXX format)
  entity_id       UUID REFERENCES entities(id) ON DELETE SET NULL,
  rgi_code        TEXT,                        -- n_mero_de_rgi normalized to numeric string
  meeting_date    TIMESTAMPTZ,
  official_name   TEXT NOT NULL,
  official_role   TEXT,
  department      TEXT,
  org_unit        TEXT,
  tipologia       TEXT,                        -- 'ALT CARREC' | 'SUBDIRECCIO...'
  interest_group  TEXT,                        -- grup_d_inter_s (free text from official)
  meeting_type    TEXT,                        -- 'Reunió' | 'Acte' | 'Dinar' | ...
  topic           TEXT,                        -- tema (free text)
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- Composite covering index: primary query pattern is entity_id + ordered by date DESC.
-- A single composite index covers the query without a separate heap fetch.
CREATE INDEX IF NOT EXISTS idx_lobby_meetings_entity_date
  ON lobby_meetings (entity_id, meeting_date DESC)
  WHERE entity_id IS NOT NULL;

-- Separate index for rgi_code lookups during sync (not at query time)
CREATE INDEX IF NOT EXISTS idx_lobby_meetings_rgi_code
  ON lobby_meetings (rgi_code)
  WHERE rgi_code IS NOT NULL;

-- Full-text search on topic.
-- Use 'simple' (not 'spanish') — 'spanish' dictionary may not exist on all Supabase instances.
-- 'simple' tokenises without stemming, sufficient for mixed Catalan/Spanish topics.
CREATE INDEX IF NOT EXISTS idx_lobby_meetings_topic_fts
  ON lobby_meetings USING GIN (to_tsvector('simple', COALESCE(topic, '')));

-- RLS: enable with public read policy (same pattern as entities table)
ALTER TABLE lobby_meetings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "lobby_meetings_public_read" ON lobby_meetings
  FOR SELECT USING (true);
