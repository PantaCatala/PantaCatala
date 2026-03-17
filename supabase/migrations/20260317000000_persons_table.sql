-- Unified persons table: single source of truth for all person-entity relationships
-- Replaces scattered data across decision_makers, executive_compensations, borme_admin_spans
--
-- Privacy: Only public names from public registries (BORME, transparency portal, entity registries).
-- No NIF, DNI, address, phone, or email stored for natural persons.

-- 1. Persons table (extends borme_person_summary concept)
CREATE TABLE IF NOT EXISTS persons (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  name_normalized TEXT NOT NULL,        -- UPPER, no diacritics, letters+spaces only (match key)
  name_display TEXT NOT NULL,           -- Best display name (with proper casing/diacritics)
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(name_normalized)
);

-- pg_trgm already enabled by borme_support migration
CREATE INDEX IF NOT EXISTS idx_persons_trgm ON persons USING gin (name_normalized gin_trgm_ops);

-- Immutable wrapper for unaccent (needed for index expressions)
CREATE OR REPLACE FUNCTION public.immutable_unaccent(input text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT AS
$$SELECT public.unaccent('public.unaccent', input)$$;

CREATE INDEX IF NOT EXISTS idx_persons_display_lower ON persons (lower(public.immutable_unaccent(name_display)));

-- 2. Junction table: person <-> entity with role and source tracking
CREATE TABLE IF NOT EXISTS person_entity_roles (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  person_id UUID NOT NULL REFERENCES persons(id) ON DELETE CASCADE,
  entity_id UUID NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
  role TEXT,                            -- "Direccio General", "Vocal", "Administrador unic", etc.
  source TEXT NOT NULL,                 -- 'decision_makers', 'executive_compensations', 'borme'
  source_id TEXT,                       -- FK to source record (compensation id, borme span id, etc.)
  is_active BOOLEAN DEFAULT true,
  first_seen DATE,
  last_seen DATE,
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(person_id, entity_id, role, source)
);

CREATE INDEX IF NOT EXISTS idx_per_entity ON person_entity_roles(entity_id);
CREATE INDEX IF NOT EXISTS idx_per_person ON person_entity_roles(person_id);
CREATE INDEX IF NOT EXISTS idx_per_source ON person_entity_roles(source);

-- 3. RLS policies
ALTER TABLE persons ENABLE ROW LEVEL SECURITY;
ALTER TABLE person_entity_roles ENABLE ROW LEVEL SECURITY;

CREATE POLICY persons_public_read ON persons FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY per_public_read ON person_entity_roles FOR SELECT TO anon, authenticated USING (true);

CREATE POLICY persons_service_write ON persons FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY per_service_write ON person_entity_roles FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 4. Updated get_person_profile RPC — uses persons table instead of entity_connections
-- Accepts the display name (from URL) and matches case-insensitively on name_display.
-- This handles BORME names (surname-first name_normalized) vs display names (first-name-first).
DROP FUNCTION IF EXISTS public.get_person_profile(text);
CREATE OR REPLACE FUNCTION public.get_person_profile(p_person_name text)
RETURNS TABLE(
  entity_id uuid, entity_slug text, entity_name text, entity_cif text,
  total_amount numeric, total_grants bigint, menjometre_score numeric,
  total_contract_amount numeric, total_contracts bigint, sole_source_pct numeric,
  total_public_funds numeric,
  roles text, person_display_name text,
  yearly_grants jsonb, yearly_financials jsonb, compensations jsonb
)
LANGUAGE sql STABLE SECURITY DEFINER
AS $function$
  WITH matched_person AS (
    SELECT id, name_normalized, name_display FROM persons
    WHERE lower(immutable_unaccent(name_display)) = lower(immutable_unaccent(p_person_name))
    LIMIT 1
  ),
  person_entities AS (
    SELECT DISTINCT per.entity_id AS eid,
      -- Pick best role: prefer non-empty, from decision_makers or compensations over borme
      (SELECT r.role FROM person_entity_roles r
       WHERE r.person_id = (SELECT id FROM matched_person) AND r.entity_id = per.entity_id
         AND r.role IS NOT NULL AND r.role != ''
       ORDER BY CASE r.source
         WHEN 'executive_compensations' THEN 1
         WHEN 'decision_makers' THEN 2
         WHEN 'borme' THEN 3 ELSE 4 END
       LIMIT 1
      ) AS best_role
    FROM matched_person mp
    JOIN person_entity_roles per ON per.person_id = mp.id
  )
  SELECT e.id, COALESCE(e.cif, e.slug), e.name, e.cif,
    e.total_amount, e.total_grants::BIGINT, e.menjometre_score,
    e.total_contract_amount, e.total_contracts::BIGINT, e.sole_source_pct,
    e.total_public_funds,
    pe.best_role,
    (SELECT mp.name_display FROM matched_person mp),
    COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'year', eys.year, 'amount', eys.total_amount, 'grants', eys.grant_count
    ) ORDER BY eys.year) FROM entity_yearly_stats eys WHERE eys.entity_id = e.id), '[]'::jsonb),
    COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'year', efy.year, 'revenue', efy.revenue,
      'personnel_cost', efy.personnel_cost, 'personnel_cost_pct', efy.personnel_cost_pct
    ) ORDER BY efy.year) FROM entity_financials_yearly efy WHERE efy.entity_id = e.id), '[]'::jsonb),
    COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'position', ec2.position, 'compensation', ec2.annual_compensation,
      'date', ec2.grant_date, 'confidence', ec2.match_confidence
    )) FROM executive_compensations ec2
    WHERE ec2.entity_id = e.id
      AND ec2.person_name = (SELECT name_normalized FROM matched_person)
    ), '[]'::jsonb)
  FROM person_entities pe
  JOIN entities e ON e.id = pe.eid
  ORDER BY e.total_public_funds DESC;
$function$;

-- 5. Updated get_top_contacts RPC — uses persons table instead of entity_connections
-- Must drop first because return type changes (max_strength was INT, now BIGINT-cast)
DROP FUNCTION IF EXISTS get_top_contacts(integer);
CREATE OR REPLACE FUNCTION get_top_contacts(lim INT DEFAULT 50)
RETURNS TABLE(
  person_name TEXT,
  entity_count BIGINT,
  total_connections BIGINT,
  max_strength INT,
  total_amount NUMERIC,
  entity_slugs TEXT[],
  entity_names TEXT[]
) AS $$
  SELECT
    p.name_display AS person_name,
    COUNT(DISTINCT per.entity_id) AS entity_count,
    COUNT(DISTINCT per.entity_id) AS total_connections,
    COUNT(DISTINCT per.entity_id)::INT AS max_strength,
    COALESCE(SUM(e.total_public_funds), 0) AS total_amount,
    array_agg(DISTINCT e.slug ORDER BY e.slug) AS entity_slugs,
    array_agg(DISTINCT e.name ORDER BY e.name) AS entity_names
  FROM persons p
  JOIN person_entity_roles per ON per.person_id = p.id
  JOIN entities e ON e.id = per.entity_id
  WHERE length(p.name_normalized) > 5
  GROUP BY p.id, p.name_display
  HAVING COUNT(DISTINCT per.entity_id) >= 2
  ORDER BY COUNT(DISTINCT per.entity_id) DESC, SUM(e.total_public_funds) DESC
  LIMIT lim;
$$ LANGUAGE sql SECURITY DEFINER STABLE;

GRANT EXECUTE ON FUNCTION get_top_contacts(INT) TO anon, authenticated;
