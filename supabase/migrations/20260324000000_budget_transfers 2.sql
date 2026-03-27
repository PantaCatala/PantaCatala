-- Budget transfers from Generalitat de Catalunya
-- Dataset: ajns-4mi7 on SODA API (analisi.transparenciacatalunya.cat)
-- ~1.6M records total, filtered to transfer chapters + December = ~5-10K rows
-- No CIF in dataset — entity matching by name normalization + manual mapping

CREATE TABLE IF NOT EXISTS budget_transfers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_id UUID REFERENCES entities(id),
  entity_slug TEXT,
  budget_name_raw TEXT NOT NULL,
  fiscal_year INTEGER NOT NULL CHECK (fiscal_year BETWEEN 2000 AND 2100),
  budget_chapter TEXT NOT NULL,
  department TEXT NOT NULL,
  budget_line TEXT NOT NULL,
  initial_budget DECIMAL(15,2) DEFAULT 0,
  approved_budget DECIMAL(15,2) DEFAULT 0,
  executed_amount DECIMAL(15,2) DEFAULT 0,
  source_dataset TEXT DEFAULT 'pressupostos_generalitat',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Dedup: split into two partial indexes for NULL entity_slug safety
CREATE UNIQUE INDEX IF NOT EXISTS uq_bt_matched
  ON budget_transfers(entity_slug, fiscal_year, budget_line, department)
  WHERE entity_slug IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_bt_unmatched
  ON budget_transfers(budget_name_raw, fiscal_year, budget_line, department)
  WHERE entity_slug IS NULL;

-- Query indexes
CREATE INDEX IF NOT EXISTS idx_bt_entity_slug_year
  ON budget_transfers(entity_slug, fiscal_year DESC)
  WHERE entity_slug IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_bt_entity_id
  ON budget_transfers(entity_id)
  WHERE entity_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_bt_fiscal_year
  ON budget_transfers(fiscal_year);

-- Entity columns for budget transfer aggregation
ALTER TABLE entities ADD COLUMN IF NOT EXISTS total_budget_transfers DECIMAL(15,2) DEFAULT 0;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS is_public_entity BOOLEAN DEFAULT FALSE;

-- RLS: public read access
ALTER TABLE budget_transfers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "bt_select_anon" ON budget_transfers FOR SELECT TO anon USING (true);
CREATE POLICY "bt_select_authenticated" ON budget_transfers FOR SELECT TO authenticated USING (true);

-- Grant access
GRANT ALL ON budget_transfers TO service_role;
GRANT SELECT ON budget_transfers TO anon, authenticated;

-- ROLLBACK (manual, if needed):
-- ALTER TABLE entities DROP COLUMN IF EXISTS total_budget_transfers;
-- ALTER TABLE entities DROP COLUMN IF EXISTS is_public_entity;
-- DROP TABLE IF EXISTS budget_transfers;
