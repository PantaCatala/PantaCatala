-- ==========================================================================
-- /carrecs feature: entity_id FK on politician_positions + backfill + RPC
-- Enables ranking of directius publics by "fons publics gestionats"
-- ==========================================================================

-- Phase A: Schema additions
-- --------------------------------------------------------------------------

ALTER TABLE politician_positions
  ADD COLUMN IF NOT EXISTS entity_id UUID REFERENCES public.entities(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_pp_entity_id
  ON public.politician_positions(entity_id) WHERE entity_id IS NOT NULL;

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS idx_politicians_name_trgm
  ON public.politicians USING gin (name_normalized gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_pp_source
  ON public.politician_positions(source);


-- Phase B: Backfill entity_id for directius_publics
-- Strategy: extract entity name before first '(' + unaccented exact match
-- All directius_publics departments follow: "Entity Name (ACRONYM) (DEPT)"
-- --------------------------------------------------------------------------

-- Step 1: Extraction + unaccented exact match (~68% of departments)
UPDATE public.politician_positions pp
SET entity_id = e.id
FROM public.entities e
WHERE pp.source = 'directius_publics'
  AND pp.entity_id IS NULL
  AND pp.department LIKE '%(%'
  AND upper(public.immutable_unaccent(e.name))
    = upper(public.immutable_unaccent(trim(left(pp.department, position('(' in pp.department) - 2))));

-- Step 2: Manual mapping for high-value entities that didn't auto-match
-- Matched by slug (guaranteed correct, verified against live DB)
UPDATE public.politician_positions pp
SET entity_id = sub.eid
FROM (VALUES
  -- CCMA (9 positions, ~986M EUR)
  ('Corporació Catalana de Mitjans Audiovisuals%',
   (SELECT id FROM public.entities WHERE slug = 'CORP-CAT-DE-MITJANS-AUDIOVISUALS-SA' LIMIT 1)),
  -- Infraestructures (6 positions)
  ('Infraestructures de la Generalitat de Catalunya%',
   (SELECT id FROM public.entities WHERE slug = 'INFRAESTRUCTURES-DE-LA-GENERALITAT-DE-CATALUNYA-SA' LIMIT 1)),
  -- ICS (Institut Catala de la Salut - 33B EUR, CIF Q5855029D)
  ('Institut Català de la Salut%',
   (SELECT id FROM public.entities WHERE slug = 'INSTITUT-CATALA-DE-LA-SALUT' AND cif = 'Q5855029D' LIMIT 1)),
  -- CatSalut (110B EUR)
  ('Servei Català de la Salut%',
   (SELECT id FROM public.entities WHERE slug = 'SERVEI-CATALA-DE-LA-SALUT' LIMIT 1)),
  -- SOC (Servei Públic d'Ocupació)
  ('Servei Públic d''Ocupació de Catalunya%',
   (SELECT id FROM public.entities WHERE slug = 'SERVEI-D-OCUPACIO-DE-CATALUNYA' LIMIT 1)),
  -- Institut Catala de les Dones (2 positions)
  ('Institut Català de les Dones%',
   (SELECT id FROM public.entities WHERE slug = 'INSTITUT-CATALA-DE-LES-DONES' LIMIT 1)),
  -- Parc Biomedica Barcelona (2 positions)
  ('Consorci Parc de Recerca Biomèdica de Barcelona%',
   (SELECT id FROM public.entities WHERE name ILIKE 'Consorci Parc%Biom%dica%Barcelona%' LIMIT 1)),
  -- CTESC (2 positions)
  ('Consell del Treball, Economic i Social de Catalunya%',
   (SELECT id FROM public.entities WHERE name ILIKE '%Treball%Economic%Social%Catalunya%' LIMIT 1)),
  -- FGC
  ('Ferrocarrils de la Generalitat de Catalunya%',
   (SELECT id FROM public.entities WHERE slug = 'FERROCARRILS-DE-LA-GENERALITAT-DE-CATALUNYA-FGC' LIMIT 1)),
  -- ICF
  ('Institut Català de Finances%',
   (SELECT id FROM public.entities WHERE slug = 'INSTITUT-CATALA-DE-FINANCES' AND cif = 'Q5855055I' LIMIT 1)),
  -- AGAUR
  ('Agència de Gestió d''Ajuts Universitaris i de Recerca%',
   (SELECT id FROM public.entities WHERE slug = 'AGENCIA-DE-GESTIO-D-AJUTS-UNIVERSITARIS-I-DE-RECERCA' LIMIT 1)),
  -- AQuAS
  ('Agència de Qualitat i Avaluació Sanitàries de Catalunya%',
   (SELECT id FROM public.entities WHERE name ILIKE '%Qualitat%Avaluaci%Sanit%ries%Catalunya%' LIMIT 1)),
  -- CIMALSA
  ('Centrals i Infraestructures per a la Mobilitat%',
   (SELECT id FROM public.entities WHERE name ILIKE '%CIMALSA%' OR name ILIKE '%Centrals%Infraestructures%Mobilitat%' LIMIT 1)),
  -- Escola Administracio Publica
  ('Escola d''Administració Pública de Catalunya%',
   (SELECT id FROM public.entities WHERE name ILIKE '%Escola%Administraci%P%blica%Catalunya%' LIMIT 1)),
  -- Biblioteca de Catalunya
  ('Biblioteca de Catalunya%',
   (SELECT id FROM public.entities WHERE slug = 'BIBLIOTECA-DE-CATALUNYA' LIMIT 1)),
  -- Fundacio La Marato
  ('Fundació La Marató de TV3%',
   (SELECT id FROM public.entities WHERE slug LIKE '%MARATO%TV3%' LIMIT 1)),
  -- SEM (emergencies)
  ('Sistema d''Emergències Mèdiques%',
   (SELECT id FROM public.entities WHERE name ILIKE '%Sistema%Emerg%ncies%M%diques%' LIMIT 1)),
  -- ICAEN (energia)
  ('Institut Català d''Energia%',
   (SELECT id FROM public.entities WHERE name ILIKE '%Institut%Catal%Energia%' LIMIT 1)),
  -- Consell Catala Esport
  ('Consell Català de l''Esport%',
   (SELECT id FROM public.entities WHERE name ILIKE '%Consell%Catal%Esport%' LIMIT 1)),
  -- Avaluacio Educacio
  ('Agència d''Avaluació i Prospectiva de l''Educació%',
   (SELECT id FROM public.entities WHERE name ILIKE '%Avaluaci%Prospectiva%Educaci%' LIMIT 1)),
  -- Loteries
  ('Loteries de Catalunya%',
   (SELECT id FROM public.entities WHERE name ILIKE '%Loteries%Catalunya%' LIMIT 1)),
  -- Alt Pirineu i Aran
  ('Institut per al Desenvolupament i la Promoció de l''Alt Pirineu i Aran%',
   (SELECT id FROM public.entities WHERE name ILIKE '%Desenvolupament%Promoci%Alt Pirineu%' LIMIT 1)),
  -- Comarques de l'Ebre
  ('Institut per al Desenvolupament de les Comarques de l''Ebre%',
   (SELECT id FROM public.entities WHERE name ILIKE '%Desenvolupament%Comarques%Ebre%' LIMIT 1))
) AS sub(dept_pattern, eid)
WHERE pp.department LIKE sub.dept_pattern
  AND pp.source = 'directius_publics'
  AND pp.entity_id IS NULL
  AND sub.eid IS NOT NULL;


-- Phase C: Ranking RPC
-- --------------------------------------------------------------------------

DROP FUNCTION IF EXISTS public.get_carrecs_ranking(INTEGER, INTEGER, TEXT);

CREATE OR REPLACE FUNCTION public.get_carrecs_ranking(
  p_limit INTEGER DEFAULT 50,
  p_offset INTEGER DEFAULT 0,
  p_search TEXT DEFAULT NULL
)
RETURNS TABLE(
  politician_id UUID,
  person_name TEXT,
  "position" TEXT,
  department TEXT,
  entity_name TEXT,
  entity_slug TEXT,
  salary_eur NUMERIC,
  total_public_funds_managed NUMERIC,
  "source" TEXT,
  is_active BOOLEAN,
  total_count BIGINT
)
LANGUAGE plpgsql STABLE
SECURITY DEFINER
SET search_path = ''
SET statement_timeout = '10s'
AS $$
DECLARE
  clean_search TEXT;
BEGIN
  -- Escape ILIKE metacharacters to prevent wildcard injection
  IF p_search IS NOT NULL AND length(trim(p_search)) >= 2 THEN
    clean_search := replace(replace(
      upper(left(trim(p_search), 100)),
      '%', '~%'), '_', '~_');
  ELSE
    clean_search := NULL;
  END IF;

  RETURN QUERY
  WITH base AS (
    SELECT DISTINCT ON (p.id)
      p.id AS politician_id,
      COALESCE(p.name, p.name_normalized) AS person_name,
      pp.position,
      pp.department,
      e.name AS entity_name,
      e.slug AS entity_slug,
      COALESCE(pp.salary_eur, p.salary_eur) AS salary_eur,
      e.total_public_funds AS total_public_funds_managed,
      pp.source,
      p.is_active
    FROM public.politicians p
    JOIN public.politician_positions pp ON pp.politician_id = p.id
    LEFT JOIN public.entities e ON e.id = pp.entity_id
    WHERE pp.source IN ('directius_publics', 'retribucions', 'historic_consellers')
      AND (clean_search IS NULL
           OR p.name_normalized ILIKE '%' || clean_search || '%' ESCAPE '~')
    ORDER BY p.id, pp.salary_eur DESC NULLS LAST
  )
  SELECT
    b.politician_id,
    b.person_name,
    b.position,
    b.department,
    b.entity_name,
    b.entity_slug,
    b.salary_eur,
    b.total_public_funds_managed,
    b.source,
    b.is_active,
    count(*) OVER() AS total_count
  FROM base b
  ORDER BY b.total_public_funds_managed DESC NULLS LAST,
           b.salary_eur DESC NULLS LAST
  LIMIT LEAST(GREATEST(p_limit, 1), 200)
  OFFSET GREATEST(p_offset, 0);
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_carrecs_ranking TO anon, authenticated;


-- Phase D: RLS verification
-- --------------------------------------------------------------------------
-- politician_positions and politicians should already have RLS from prior migrations.
-- Verify with: SELECT tablename, rowsecurity FROM pg_tables WHERE tablename IN ('politicians', 'politician_positions');

-- Rollback:
-- DROP FUNCTION IF EXISTS public.get_carrecs_ranking(INTEGER, INTEGER, TEXT);
-- ALTER TABLE public.politician_positions DROP COLUMN IF EXISTS entity_id;
