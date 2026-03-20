-- Politician position history table
-- Stores all documented positions from multiple sources
-- to compute total_public_years accurately

CREATE TABLE IF NOT EXISTS politician_positions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  politician_id UUID NOT NULL REFERENCES politicians(id) ON DELETE CASCADE,
  position TEXT,
  department TEXT,
  start_date DATE,
  end_date DATE,
  salary_eur NUMERIC(12,2),
  source TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_politician_positions_dedup
  ON politician_positions(politician_id, source, COALESCE(position,''), COALESCE(start_date, '1900-01-01'));

CREATE INDEX IF NOT EXISTS idx_politician_positions_politician
  ON politician_positions(politician_id);

ALTER TABLE politicians ADD COLUMN IF NOT EXISTS total_public_years NUMERIC(6,2);
ALTER TABLE politicians ADD COLUMN IF NOT EXISTS total_public_years_pctl NUMERIC(5,2);

ALTER TABLE politician_positions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public read politician_positions" ON politician_positions;
CREATE POLICY "Public read politician_positions" ON politician_positions FOR SELECT USING (true);
