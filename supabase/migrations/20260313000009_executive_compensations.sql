-- Executive compensations from SODA dataset ut3h-wvbc
-- Retribucions de càrrecs directius d'entitats que reben >10K€ en subvencions
-- Llei 19/2014 de transparència

-- Individual compensation records
CREATE TABLE IF NOT EXISTS executive_compensations (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  entity_id UUID NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
  person_name TEXT NOT NULL,
  position TEXT NOT NULL,
  annual_compensation NUMERIC(12,2) NOT NULL,
  grant_description TEXT,
  grant_date DATE,
  granting_unit TEXT,
  source TEXT DEFAULT 'soda_retribucions',
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(entity_id, person_name, position)
);
CREATE INDEX IF NOT EXISTS idx_exec_comp_entity ON executive_compensations(entity_id);

-- Precomputed metrics on entities (avoid extra queries at runtime)
ALTER TABLE entities ADD COLUMN IF NOT EXISTS exec_compensation_total NUMERIC(14,2);
ALTER TABLE entities ADD COLUMN IF NOT EXISTS exec_comp_to_revenue_pct NUMERIC(5,2);
ALTER TABLE entities ADD COLUMN IF NOT EXISTS exec_comp_to_grants_pct NUMERIC(5,2);

-- RPC function for fetching compensations in entity page
CREATE OR REPLACE FUNCTION get_executive_compensations(p_entity_id UUID)
RETURNS TABLE(person_name TEXT, "position" TEXT, annual_compensation NUMERIC, grant_description TEXT)
LANGUAGE sql STABLE AS $$
  SELECT person_name, "position", annual_compensation, grant_description
  FROM executive_compensations
  WHERE entity_id = p_entity_id AND annual_compensation > 0
  ORDER BY annual_compensation DESC;
$$;
