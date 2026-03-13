-- Entity financials per year (from SODA comptes anuals)
CREATE TABLE entity_financials_yearly (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_id UUID NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
  year SMALLINT NOT NULL,
  revenue NUMERIC(15,2),
  grant_income NUMERIC(15,2),
  personnel_cost NUMERIC(15,2),
  grant_dependency_pct NUMERIC(5,2),
  personnel_cost_pct NUMERIC(5,2),
  source TEXT DEFAULT 'soda_comptes_anuals',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(entity_id, year)
);

CREATE INDEX idx_efy_entity ON entity_financials_yearly(entity_id);

ALTER TABLE entity_financials_yearly ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public read financials" ON entity_financials_yearly
  FOR SELECT TO anon USING (true);
CREATE POLICY "Service write financials" ON entity_financials_yearly
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- Average columns on entities for fast reads + scoring
ALTER TABLE entities ADD COLUMN IF NOT EXISTS avg_grant_dependency_pct NUMERIC(5,2);
ALTER TABLE entities ADD COLUMN IF NOT EXISTS avg_personnel_cost_pct NUMERIC(5,2);
ALTER TABLE entities ADD COLUMN IF NOT EXISTS financial_years_count SMALLINT DEFAULT 0;
