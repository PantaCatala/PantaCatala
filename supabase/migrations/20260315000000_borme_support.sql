-- BORME (Boletín Oficial del Registro Mercantil) integration tables
-- Stores structured company governance data parsed from official BORME PDFs
--
-- BORME Section A PDFs do NOT contain NIF/CIF directly.
-- NIF is resolved by matching BORME company names to entities.cif via slug.
-- Only companies that match our entities (and have CIF) are imported.

-- Companies registered in BORME (matched to entities by name, keyed by NIF)
CREATE TABLE IF NOT EXISTS borme_companies (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,            -- slugified company name from BORME
  name TEXT NOT NULL,                   -- original company name from BORME
  nif TEXT NOT NULL UNIQUE,             -- CIF resolved from matched entity (UID)
  provincia TEXT,                       -- Barcelona, Girona, Lleida, Tarragona
  matched_entity_id UUID REFERENCES entities(id),
  matched_entity_slug TEXT,
  last_borme_id TEXT,
  last_borme_date DATE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Admin role spans (nombramientos + ceses → start/end dates)
-- FK on company NIF (more reliable than slug for joins)
CREATE TABLE IF NOT EXISTS borme_admin_spans (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  company_nif TEXT NOT NULL REFERENCES borme_companies(nif),
  person_name TEXT NOT NULL,           -- "APELLIDO1 APELLIDO2 NOMBRE" uppercase
  person_name_display TEXT NOT NULL,   -- "Nombre Apellido1 Apellido2"
  role TEXT NOT NULL,                  -- ADM.UNICO, ADM.SOLIDAR., CONSEJERO, LIQUIDADOR, etc.
  date_start DATE NOT NULL,
  date_end DATE,                       -- NULL = currently active
  borme_id_start TEXT NOT NULL,        -- e.g. "BORME-A-45-08"
  borme_id_end TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Aggregated person summary for search and network analysis
CREATE TABLE IF NOT EXISTS borme_person_summary (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  person_name TEXT NOT NULL UNIQUE,
  person_name_display TEXT NOT NULL,
  total_companies INT DEFAULT 0,
  active_companies INT DEFAULT 0,
  total_roles INT DEFAULT 0,
  active_roles INT DEFAULT 0,
  first_seen DATE,
  last_seen DATE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Import log to track which files have been processed
CREATE TABLE IF NOT EXISTS borme_import_log (
  file_name TEXT PRIMARY KEY,
  entries_count INT,
  imported_at TIMESTAMPTZ DEFAULT NOW()
);

-- Performance indexes
CREATE INDEX IF NOT EXISTS idx_borme_companies_slug ON borme_companies(slug);
CREATE INDEX IF NOT EXISTS idx_borme_companies_nif ON borme_companies(nif) WHERE nif IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_borme_companies_matched ON borme_companies(matched_entity_slug) WHERE matched_entity_slug IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_borme_spans_company ON borme_admin_spans(company_nif);
CREATE INDEX IF NOT EXISTS idx_borme_spans_person ON borme_admin_spans(person_name);
CREATE INDEX IF NOT EXISTS idx_borme_spans_open ON borme_admin_spans(company_nif, person_name, role) WHERE date_end IS NULL;

-- Trigram index for fuzzy person search
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS idx_bps_trgm ON borme_person_summary USING gin(person_name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_bps_companies ON borme_person_summary(total_companies DESC);

-- Entity flags for BORME data presence
ALTER TABLE entities ADD COLUMN IF NOT EXISTS has_borme_data BOOLEAN DEFAULT FALSE;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS borme_admin_count INT DEFAULT 0;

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
    bas.role AS relation_type,
    bas.date_start,
    bas.date_end,
    bas.borme_id_start AS source_borme_id,
    bas.date_start AS source_borme_date,
    (bas.date_end IS NULL) AS is_active
  FROM borme_admin_spans bas
  JOIN borme_companies bc ON bc.nif = bas.company_nif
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
    bas.role AS relation_type,
    bas.date_start,
    bas.date_end,
    (bas.date_end IS NULL) AS is_active
  FROM borme_admin_spans bas
  JOIN borme_companies bc ON bc.nif = bas.company_nif
  LEFT JOIN entities e ON e.id = bc.matched_entity_id
  WHERE UPPER(bas.person_name) = UPPER(p_person_name)
  ORDER BY (bas.date_end IS NULL) DESC, bas.date_start DESC NULLS LAST;
$$;
