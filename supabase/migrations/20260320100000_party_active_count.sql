-- Add active_count column to party_scores to track currently active politicians per party
-- A party with active_count = 0 is considered "historic" (no currently serving officials)
ALTER TABLE party_scores ADD COLUMN IF NOT EXISTS active_count integer DEFAULT 0;
