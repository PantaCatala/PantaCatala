-- Compound index for CIF-based contract aggregation (filters on superseded + groups by cif)
CREATE INDEX IF NOT EXISTS idx_contracts_cif_year ON contracts(cif, contract_year)
  WHERE cif IS NOT NULL AND superseded IS NOT TRUE;
