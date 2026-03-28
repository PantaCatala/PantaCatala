-- Migration: 20260328050000_entities_lobby_rgi_code
--
-- Adds lobby_rgi_code to entities table.
-- This is the RGI registration number from gwpn-de62 (num_inscripcio field),
-- used to join with the meeting agenda dataset hd8k-y28e (n_mero_de_rgi field).
-- Without this column the meetings pipeline join chain is impossible.
--
-- Populated by: scripts/sync-soda-lobby.ts

ALTER TABLE entities
  ADD COLUMN IF NOT EXISTS lobby_rgi_code TEXT;

CREATE INDEX IF NOT EXISTS idx_entities_lobby_rgi_code
  ON entities (lobby_rgi_code)
  WHERE lobby_rgi_code IS NOT NULL;
