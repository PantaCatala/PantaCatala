-- Contracts support: new contracts table + entity aggregate columns
-- Source: contractes.cat (SODA API dataset ybgg-dgi6)

-- New contracts table (separate from grants — different data model)
CREATE TABLE IF NOT EXISTS contracts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_id UUID REFERENCES entities(id),
  entity_slug TEXT,
  cif TEXT,

  -- Contract identifiers
  codi_expedient TEXT,
  source_dataset TEXT DEFAULT 'contractes_cat',

  -- Financial (store both, aggregate on excl. VAT)
  amount DECIMAL(15,2),          -- import_adjudicacio_sense_iva
  amount_with_vat DECIMAL(15,2), -- import_adjudicacio_amb_iva

  -- Temporal
  contract_year INTEGER,
  contract_date DATE,

  -- Administrative
  organ TEXT,
  contract_type TEXT,
  procedure_type TEXT,
  cpv_code TEXT,
  description TEXT,

  -- Metadata
  num_bidders INTEGER,
  superseded BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Partial unique constraint on expedition code + entity
CREATE UNIQUE INDEX IF NOT EXISTS uq_contract_expedient
  ON contracts(codi_expedient, entity_slug)
  WHERE codi_expedient IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_contracts_entity ON contracts(entity_id);
CREATE INDEX IF NOT EXISTS idx_contracts_slug ON contracts(entity_slug);
CREATE INDEX IF NOT EXISTS idx_contracts_year ON contracts(contract_year);
CREATE INDEX IF NOT EXISTS idx_contracts_cif ON contracts(cif) WHERE cif IS NOT NULL;

-- Add contract aggregates to entities table
ALTER TABLE entities ADD COLUMN IF NOT EXISTS total_contracts INTEGER DEFAULT 0;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS total_contract_amount DECIMAL(15,2) DEFAULT 0;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS total_public_funds DECIMAL(15,2) DEFAULT 0;

-- Add contract stats to yearly stats
ALTER TABLE entity_yearly_stats ADD COLUMN IF NOT EXISTS contract_count INTEGER DEFAULT 0;
ALTER TABLE entity_yearly_stats ADD COLUMN IF NOT EXISTS contract_amount DECIMAL(15,2) DEFAULT 0;

-- RLS: read-only for anon/authenticated
ALTER TABLE contracts ENABLE ROW LEVEL SECURITY;
CREATE POLICY contracts_read ON contracts FOR SELECT TO anon, authenticated USING (true);

-- Grant service_role full access
GRANT ALL ON contracts TO service_role;
GRANT SELECT ON contracts TO anon, authenticated;
