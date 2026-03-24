-- Add convenis (public cooperation agreements) support
-- Dataset: exh2-diuf on SODA API (analisi.transparenciacatalunya.cat)
-- ~53K records, 1982-2026, no CIF (slug-based entity matching)

CREATE TABLE IF NOT EXISTS convenis (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_id UUID REFERENCES entities(id),
  entity_slug TEXT,
  conveni_number TEXT,
  title TEXT,
  purpose TEXT,
  category TEXT,
  section_code TEXT,
  section TEXT,
  signatory_department TEXT,
  signatory_local_entities TEXT,
  signatory_others TEXT,
  aoc_codes TEXT,
  amount_generalitat DECIMAL(15,2),
  amount_local DECIMAL(15,2),
  amount_other DECIMAL(15,2),
  amount_total DECIMAL(15,2),
  signature_date DATE,
  signature_year INTEGER,
  expiry_date DATE,
  is_active BOOLEAN,
  is_renewable BOOLEAN,
  document_url TEXT,
  source_dataset TEXT DEFAULT 'convenis_cat',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Dedup: one row per conveni per entity
CREATE UNIQUE INDEX IF NOT EXISTS idx_convenis_number_slug
  ON convenis(conveni_number, entity_slug)
  WHERE conveni_number IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_convenis_entity_id ON convenis(entity_id);
CREATE INDEX IF NOT EXISTS idx_convenis_entity_slug ON convenis(entity_slug);
CREATE INDEX IF NOT EXISTS idx_convenis_year ON convenis(signature_year);

-- Entity columns for conveni aggregation
ALTER TABLE entities ADD COLUMN IF NOT EXISTS total_convenis INTEGER DEFAULT 0;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS total_conveni_amount DECIMAL(15,2) DEFAULT 0;

-- RLS: public read access (same pattern as contracts)
ALTER TABLE convenis ENABLE ROW LEVEL SECURITY;
CREATE POLICY "convenis_select_anon" ON convenis FOR SELECT TO anon USING (true);
CREATE POLICY "convenis_select_authenticated" ON convenis FOR SELECT TO authenticated USING (true);

-- Grant access to service role for inserts
GRANT ALL ON convenis TO service_role;
GRANT SELECT ON convenis TO anon, authenticated;
