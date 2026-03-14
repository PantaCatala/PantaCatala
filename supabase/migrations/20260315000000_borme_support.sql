-- BORME (Boletín Oficial del Registro Mercantil) integration tables
-- Stores structured company governance data parsed from official BORME PDFs

-- Companies registered in BORME (matched to entities by CIF)
CREATE TABLE IF NOT EXISTS borme_companies (
  id SERIAL PRIMARY KEY,
  nif TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  matched_entity_id UUID REFERENCES entities(id),
  matched_entity_slug TEXT,
  province TEXT,                       -- Barcelona, Girona, Lleida, Tarragona
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Admin role spans (nombramientos + ceses → start/end dates)
CREATE TABLE IF NOT EXISTS borme_admin_spans (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES borme_companies(id),
  person_name TEXT NOT NULL,           -- "APELLIDO1 APELLIDO2 NOMBRE" uppercase
  person_name_display TEXT,            -- "Nombre Apellido1 Apellido2"
  relation_type TEXT NOT NULL,         -- Adm. Unico, Adm. Solid., Conseller, Liquidador, etc.
  date_start DATE,
  date_end DATE,                       -- NULL = currently active
  source_borme_id TEXT,                -- e.g. "BORME-A-2024-102-08"
  source_borme_date DATE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Aggregated person summary for search and network analysis
CREATE TABLE IF NOT EXISTS borme_person_summary (
  id SERIAL PRIMARY KEY,
  person_name TEXT NOT NULL UNIQUE,
  person_name_display TEXT,
  company_count INTEGER DEFAULT 0,
  active_roles INTEGER DEFAULT 0,
  total_roles INTEGER DEFAULT 0,
  total_entity_amount NUMERIC DEFAULT 0   -- sum of total_public_funds of matched entities
);

-- Performance indexes
CREATE INDEX IF NOT EXISTS idx_borme_co_nif ON borme_companies(nif);
CREATE INDEX IF NOT EXISTS idx_borme_co_entity ON borme_companies(matched_entity_id);
CREATE INDEX IF NOT EXISTS idx_borme_co_slug ON borme_companies(matched_entity_slug);
CREATE INDEX IF NOT EXISTS idx_bas_company ON borme_admin_spans(company_id);
CREATE INDEX IF NOT EXISTS idx_bas_person ON borme_admin_spans(person_name);
CREATE INDEX IF NOT EXISTS idx_bas_active ON borme_admin_spans(company_id) WHERE date_end IS NULL;

-- Trigram index for fuzzy person search
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS idx_bps_trgm ON borme_person_summary USING gin(person_name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_bps_companies ON borme_person_summary(company_count DESC);

-- Entity flags for BORME data presence
ALTER TABLE entities ADD COLUMN IF NOT EXISTS has_borme_data BOOLEAN DEFAULT FALSE;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS borme_admin_count INTEGER DEFAULT 0;

-- RPC function: get BORME governance for an entity
CREATE OR REPLACE FUNCTION get_borme_governance(p_entity_id UUID)
RETURNS TABLE(
  person_name TEXT,
  person_name_display TEXT,
  relation_type TEXT,
  date_start DATE,
  date_end DATE,
  source_borme_id TEXT,
  source_borme_date DATE,
  is_active BOOLEAN
)
LANGUAGE sql SECURITY DEFINER STABLE AS $$
  SELECT
    bas.person_name,
    bas.person_name_display,
    bas.relation_type,
    bas.date_start,
    bas.date_end,
    bas.source_borme_id,
    bas.source_borme_date,
    (bas.date_end IS NULL) AS is_active
  FROM borme_admin_spans bas
  JOIN borme_companies bc ON bc.id = bas.company_id
  WHERE bc.matched_entity_id = p_entity_id
  ORDER BY (bas.date_end IS NULL) DESC, bas.date_start DESC NULLS LAST;
$$;

-- RPC function: get BORME roles for a person (for person profile page)
CREATE OR REPLACE FUNCTION get_borme_person_roles(p_person_name TEXT)
RETURNS TABLE(
  company_nif TEXT,
  company_name TEXT,
  entity_slug TEXT,
  entity_total_public_funds NUMERIC,
  relation_type TEXT,
  date_start DATE,
  date_end DATE,
  is_active BOOLEAN
)
LANGUAGE sql SECURITY DEFINER STABLE AS $$
  SELECT
    bc.nif AS company_nif,
    bc.name AS company_name,
    bc.matched_entity_slug AS entity_slug,
    e.total_public_funds AS entity_total_public_funds,
    bas.relation_type,
    bas.date_start,
    bas.date_end,
    (bas.date_end IS NULL) AS is_active
  FROM borme_admin_spans bas
  JOIN borme_companies bc ON bc.id = bas.company_id
  LEFT JOIN entities e ON e.id = bc.matched_entity_id
  WHERE UPPER(bas.person_name) = UPPER(p_person_name)
  ORDER BY (bas.date_end IS NULL) DESC, bas.date_start DESC NULLS LAST;
$$;
