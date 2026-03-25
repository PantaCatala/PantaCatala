-- ==========================================================================
-- Party Hub RPCs: Power functions for the enriched party detail page
-- Provides: stats, position types, controlled entities, government breakdown,
--           and a paginated person list per party.
-- ==========================================================================

-- --------------------------------------------------------------------------
-- 1. get_party_hub_stats(p_party) — Hero stats for party page
-- --------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.get_party_hub_stats(TEXT);
CREATE OR REPLACE FUNCTION public.get_party_hub_stats(p_party TEXT)
RETURNS TABLE(
  total_active_positions BIGINT,
  total_salary_mass NUMERIC,
  avg_salary NUMERIC,
  total_entities_controlled BIGINT,
  total_funds_managed NUMERIC,
  avg_years_in_office NUMERIC
) LANGUAGE sql STABLE
SECURITY DEFINER
SET search_path = ''
SET statement_timeout = '10s'
AS $$
  SELECT
    COUNT(DISTINCT pp.id)::BIGINT AS total_active_positions,
    ROUND(COALESCE(SUM(pp.salary_eur), 0)) AS total_salary_mass,
    ROUND(AVG(pp.salary_eur) FILTER (WHERE pp.salary_eur > 0)) AS avg_salary,
    COUNT(DISTINCT pp.entity_id)::BIGINT AS total_entities_controlled,
    (
      SELECT COALESCE(SUM(e.total_public_funds), 0)
      FROM public.entities e
      WHERE e.id IN (
        SELECT DISTINCT pp2.entity_id
        FROM public.politician_positions pp2
        JOIN public.politicians p2 ON p2.id = pp2.politician_id
        WHERE p2.party = p_party AND p2.is_active = true
          AND pp2.end_date IS NULL AND pp2.entity_id IS NOT NULL
      )
    ) AS total_funds_managed,
    ROUND(AVG(p.accumulated_years) FILTER (WHERE p.accumulated_years > 0), 1) AS avg_years_in_office
  FROM public.politician_positions pp
  JOIN public.politicians p ON p.id = pp.politician_id
  WHERE p.party = p_party
    AND p.is_active = true
    AND pp.end_date IS NULL
    AND pp.source NOT IN ('wikipedia', 'expresidents', 'wikidata', 'congreso');
$$;

GRANT EXECUTE ON FUNCTION public.get_party_hub_stats(TEXT) TO anon, authenticated;

-- --------------------------------------------------------------------------
-- 2. get_party_positions_by_type(p_party) — Breakdown by peer_group
-- --------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.get_party_positions_by_type(TEXT);
CREATE OR REPLACE FUNCTION public.get_party_positions_by_type(p_party TEXT)
RETURNS TABLE(
  peer_group TEXT,
  position_count BIGINT,
  salary_mass NUMERIC
) LANGUAGE sql STABLE
SECURITY DEFINER
SET search_path = ''
SET statement_timeout = '10s'
AS $$
  SELECT
    COALESCE(p.peer_group, 'Altres') AS peer_group,
    COUNT(DISTINCT p.id)::BIGINT AS position_count,
    ROUND(COALESCE(SUM(pp.salary_eur), 0)) AS salary_mass
  FROM public.politicians p
  JOIN public.politician_positions pp ON pp.politician_id = p.id
  WHERE p.party = p_party
    AND p.is_active = true
    AND pp.end_date IS NULL
    AND pp.source NOT IN ('wikipedia', 'expresidents', 'wikidata', 'congreso')
  GROUP BY COALESCE(p.peer_group, 'Altres')
  ORDER BY position_count DESC;
$$;

GRANT EXECUTE ON FUNCTION public.get_party_positions_by_type(TEXT) TO anon, authenticated;

-- --------------------------------------------------------------------------
-- 3. get_party_controlled_entities(p_party, p_limit, p_offset)
-- Binary attribution: if any active politician from the party holds a position
-- at the entity, the entity appears with its full total_public_funds.
-- --------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.get_party_controlled_entities(TEXT, INTEGER, INTEGER);
CREATE OR REPLACE FUNCTION public.get_party_controlled_entities(
  p_party TEXT,
  p_limit INTEGER DEFAULT 50,
  p_offset INTEGER DEFAULT 0
)
RETURNS TABLE(
  entity_id UUID,
  entity_name TEXT,
  entity_slug TEXT,
  total_public_funds NUMERIC,
  positions_count BIGINT,
  total_count BIGINT
) LANGUAGE plpgsql STABLE
SECURITY DEFINER
SET search_path = ''
SET statement_timeout = '10s'
AS $$
DECLARE
  v_total BIGINT;
BEGIN
  -- Count total controlled entities
  SELECT COUNT(DISTINCT e.id) INTO v_total
  FROM public.entities e
  JOIN public.politician_positions pp ON pp.entity_id = e.id
  JOIN public.politicians p ON p.id = pp.politician_id
  WHERE p.party = p_party AND p.is_active = true AND pp.end_date IS NULL;

  RETURN QUERY
  SELECT
    e.id AS entity_id,
    e.name AS entity_name,
    e.slug AS entity_slug,
    COALESCE(e.total_public_funds, 0) AS total_public_funds,
    COUNT(DISTINCT pp.id)::BIGINT AS positions_count,
    v_total AS total_count
  FROM public.entities e
  JOIN public.politician_positions pp ON pp.entity_id = e.id
  JOIN public.politicians p ON p.id = pp.politician_id
  WHERE p.party = p_party AND p.is_active = true AND pp.end_date IS NULL
  GROUP BY e.id, e.name, e.slug, e.total_public_funds
  ORDER BY COALESCE(e.total_public_funds, 0) DESC
  LIMIT LEAST(GREATEST(p_limit, 1), 200)
  OFFSET GREATEST(p_offset, 0);
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_party_controlled_entities(TEXT, INTEGER, INTEGER) TO anon, authenticated;

-- --------------------------------------------------------------------------
-- 4. get_party_government_breakdown(p_party) — Active positions by appointing government
-- --------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.get_party_government_breakdown(TEXT);
CREATE OR REPLACE FUNCTION public.get_party_government_breakdown(p_party TEXT)
RETURNS TABLE(
  government_name TEXT,
  president TEXT,
  coalition_parties TEXT[],
  appointment_count BIGINT,
  salary_mass NUMERIC
) LANGUAGE sql STABLE
SECURITY DEFINER
SET search_path = ''
SET statement_timeout = '10s'
AS $$
  SELECT
    g.name AS government_name,
    g.president,
    g.coalition_parties,
    COUNT(DISTINCT pp.id)::BIGINT AS appointment_count,
    ROUND(COALESCE(SUM(pp.salary_eur), 0)) AS salary_mass
  FROM public.politician_positions pp
  JOIN public.politicians p ON p.id = pp.politician_id
  JOIN public.governments g ON g.id = pp.appointing_government_id
  WHERE p.party = p_party
    AND p.is_active = true
    AND pp.end_date IS NULL
    AND pp.source NOT IN ('wikipedia', 'expresidents', 'wikidata', 'congreso')
  GROUP BY g.name, g.president, g.coalition_parties, g.start_date
  ORDER BY g.start_date DESC;
$$;

GRANT EXECUTE ON FUNCTION public.get_party_government_breakdown(TEXT) TO anon, authenticated;

-- --------------------------------------------------------------------------
-- 5. get_party_persons(p_party, p_limit, p_offset, p_search, p_sort)
-- Paginated person list for the party page (absorbs /carrecs functionality)
-- --------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.get_party_persons(TEXT, INTEGER, INTEGER, TEXT, TEXT);
CREATE OR REPLACE FUNCTION public.get_party_persons(
  p_party TEXT,
  p_limit INTEGER DEFAULT 50,
  p_offset INTEGER DEFAULT 0,
  p_search TEXT DEFAULT NULL,
  p_sort TEXT DEFAULT 'salary'
)
RETURNS TABLE(
  politician_id UUID,
  person_name TEXT,
  peer_group TEXT,
  "position" TEXT,
  department TEXT,
  entity_name TEXT,
  entity_slug TEXT,
  salary_eur NUMERIC,
  total_public_funds_managed NUMERIC,
  government_name TEXT,
  appointment_source TEXT,
  acord_govern_code TEXT,
  is_active BOOLEAN,
  total_count BIGINT
) LANGUAGE plpgsql STABLE
SECURITY DEFINER
SET search_path = ''
SET statement_timeout = '10s'
AS $$
DECLARE
  v_search TEXT;
  v_total BIGINT;
BEGIN
  -- Prepare search term
  IF p_search IS NOT NULL AND length(trim(p_search)) >= 2 THEN
    v_search := '%' || replace(replace(trim(upper(p_search)), '%', '~%'), '_', '~_') || '%';
  ELSE
    v_search := NULL;
  END IF;

  -- Count total
  SELECT COUNT(DISTINCT p.id) INTO v_total
  FROM public.politicians p
  JOIN public.politician_positions pp ON pp.politician_id = p.id
  WHERE p.party = p_party
    AND p.is_active = true
    AND pp.end_date IS NULL
    AND pp.source NOT IN ('wikipedia', 'expresidents', 'wikidata', 'congreso')
    AND (v_search IS NULL OR p.name_normalized LIKE v_search ESCAPE '~');

  RETURN QUERY
  SELECT
    p.id AS politician_id,
    p.name AS person_name,
    p.peer_group,
    pp.position,
    pp.department,
    e.name AS entity_name,
    e.slug AS entity_slug,
    pp.salary_eur,
    COALESCE(e.total_public_funds, 0) AS total_public_funds_managed,
    g.name AS government_name,
    pp.appointment_source,
    pp.acord_govern_code,
    p.is_active,
    v_total AS total_count
  FROM public.politicians p
  JOIN public.politician_positions pp ON pp.politician_id = p.id
  LEFT JOIN public.entities e ON e.id = pp.entity_id
  LEFT JOIN public.governments g ON g.id = pp.appointing_government_id
  WHERE p.party = p_party
    AND p.is_active = true
    AND pp.end_date IS NULL
    AND pp.source NOT IN ('wikipedia', 'expresidents', 'wikidata', 'congreso')
    AND (v_search IS NULL OR p.name_normalized LIKE v_search ESCAPE '~')
  ORDER BY
    CASE WHEN p_sort = 'funds' THEN COALESCE(e.total_public_funds, 0) ELSE 0 END DESC,
    CASE WHEN p_sort = 'salary' OR p_sort IS NULL THEN COALESCE(pp.salary_eur, 0) ELSE 0 END DESC,
    CASE WHEN p_sort = 'name' THEN p.name ELSE '' END ASC,
    p.name ASC
  LIMIT LEAST(GREATEST(p_limit, 1), 200)
  OFFSET GREATEST(p_offset, 0);
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_party_persons(TEXT, INTEGER, INTEGER, TEXT, TEXT) TO anon, authenticated;

-- --------------------------------------------------------------------------
-- Rollback (manual):
-- DROP FUNCTION IF EXISTS public.get_party_persons(TEXT, INTEGER, INTEGER, TEXT, TEXT);
-- DROP FUNCTION IF EXISTS public.get_party_government_breakdown(TEXT);
-- DROP FUNCTION IF EXISTS public.get_party_controlled_entities(TEXT, INTEGER, INTEGER);
-- DROP FUNCTION IF EXISTS public.get_party_positions_by_type(TEXT);
-- DROP FUNCTION IF EXISTS public.get_party_hub_stats(TEXT);
-- --------------------------------------------------------------------------
