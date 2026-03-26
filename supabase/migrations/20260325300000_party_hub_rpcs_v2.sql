-- ==========================================================================
-- Party Hub RPCs v2: Use appointing_party instead of politicians.party
-- appointing_party = which coalition partner controlled the department
-- when the appointment was made (official, based on government composition)
-- ==========================================================================

-- --------------------------------------------------------------------------
-- 1. get_party_hub_stats(p_party) — Hero stats
-- Now uses appointing_party from politician_positions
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
SECURITY DEFINER SET search_path = '' SET statement_timeout = '10s'
AS $$
  WITH party_positions AS (
    SELECT pp.id, pp.politician_id, pp.salary_eur, pp.entity_id
    FROM public.politician_positions pp
    WHERE pp.appointing_party = p_party
      AND pp.end_date IS NULL
      AND pp.source IN ('retribucions', 'activitats', 'gobierto', 'directius_publics')
  )
  SELECT
    COUNT(DISTINCT pp.id)::BIGINT,
    ROUND(COALESCE(SUM(pp.salary_eur), 0)),
    ROUND(AVG(pp.salary_eur) FILTER (WHERE pp.salary_eur > 0)),
    COUNT(DISTINCT pp.entity_id)::BIGINT,
    (SELECT COALESCE(SUM(e.total_public_funds), 0)
     FROM public.entities e
     WHERE e.id IN (SELECT DISTINCT entity_id FROM party_positions WHERE entity_id IS NOT NULL)),
    ROUND(AVG(p.accumulated_years) FILTER (WHERE p.accumulated_years > 0), 1)
  FROM party_positions pp
  JOIN public.politicians p ON p.id = pp.politician_id;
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
SECURITY DEFINER SET search_path = '' SET statement_timeout = '10s'
AS $$
  SELECT
    COALESCE(p.peer_group, 'Altres'),
    COUNT(DISTINCT p.id)::BIGINT,
    ROUND(COALESCE(SUM(pp.salary_eur), 0))
  FROM public.politician_positions pp
  JOIN public.politicians p ON p.id = pp.politician_id
  WHERE pp.appointing_party = p_party
    AND pp.end_date IS NULL
    AND pp.source IN ('retribucions', 'activitats', 'gobierto', 'directius_publics')
  GROUP BY 1
  ORDER BY 2 DESC;
$$;
GRANT EXECUTE ON FUNCTION public.get_party_positions_by_type(TEXT) TO anon, authenticated;

-- --------------------------------------------------------------------------
-- 3. get_party_controlled_entities(p_party, p_limit, p_offset)
-- --------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.get_party_controlled_entities(TEXT, INTEGER, INTEGER);
CREATE OR REPLACE FUNCTION public.get_party_controlled_entities(
  p_party TEXT, p_limit INTEGER DEFAULT 50, p_offset INTEGER DEFAULT 0
)
RETURNS TABLE(
  entity_id UUID, entity_name TEXT, entity_slug TEXT,
  total_public_funds NUMERIC, positions_count BIGINT, total_count BIGINT
) LANGUAGE plpgsql STABLE
SECURITY DEFINER SET search_path = '' SET statement_timeout = '10s'
AS $$
DECLARE v_total BIGINT;
BEGIN
  SELECT COUNT(DISTINCT e.id) INTO v_total
  FROM public.entities e
  JOIN public.politician_positions pp ON pp.entity_id = e.id
  WHERE pp.appointing_party = p_party AND pp.end_date IS NULL;

  RETURN QUERY
  SELECT e.id, e.name, e.slug,
    COALESCE(e.total_public_funds, 0),
    COUNT(DISTINCT pp.id)::BIGINT,
    v_total
  FROM public.entities e
  JOIN public.politician_positions pp ON pp.entity_id = e.id
  WHERE pp.appointing_party = p_party AND pp.end_date IS NULL
  GROUP BY e.id, e.name, e.slug, e.total_public_funds
  ORDER BY COALESCE(e.total_public_funds, 0) DESC
  LIMIT LEAST(GREATEST(p_limit, 1), 200)
  OFFSET GREATEST(p_offset, 0);
END;
$$;
GRANT EXECUTE ON FUNCTION public.get_party_controlled_entities(TEXT, INTEGER, INTEGER) TO anon, authenticated;

-- --------------------------------------------------------------------------
-- 4. get_party_government_breakdown(p_party) — By appointing government
-- --------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.get_party_government_breakdown(TEXT);
CREATE OR REPLACE FUNCTION public.get_party_government_breakdown(p_party TEXT)
RETURNS TABLE(
  government_name TEXT, president TEXT, coalition_parties TEXT[],
  appointment_count BIGINT, salary_mass NUMERIC
) LANGUAGE sql STABLE
SECURITY DEFINER SET search_path = '' SET statement_timeout = '10s'
AS $$
  SELECT g.name, g.president, g.coalition_parties,
    COUNT(DISTINCT pp.id)::BIGINT,
    ROUND(COALESCE(SUM(pp.salary_eur), 0))
  FROM public.politician_positions pp
  JOIN public.governments g ON g.id = pp.appointing_government_id
  WHERE pp.appointing_party = p_party
    AND pp.end_date IS NULL
    AND pp.source IN ('retribucions', 'activitats', 'gobierto', 'directius_publics')
  GROUP BY g.name, g.president, g.coalition_parties, g.start_date
  ORDER BY g.start_date DESC;
$$;
GRANT EXECUTE ON FUNCTION public.get_party_government_breakdown(TEXT) TO anon, authenticated;

-- --------------------------------------------------------------------------
-- 5. get_party_persons(p_party, p_limit, p_offset, p_search, p_sort)
-- --------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.get_party_persons(TEXT, INTEGER, INTEGER, TEXT, TEXT);
CREATE OR REPLACE FUNCTION public.get_party_persons(
  p_party TEXT, p_limit INTEGER DEFAULT 50, p_offset INTEGER DEFAULT 0,
  p_search TEXT DEFAULT NULL, p_sort TEXT DEFAULT 'salary'
)
RETURNS TABLE(
  politician_id UUID, person_name TEXT, peer_group TEXT,
  "position" TEXT, department TEXT,
  entity_name TEXT, entity_slug TEXT,
  salary_eur NUMERIC, total_public_funds_managed NUMERIC,
  government_name TEXT, appointment_source TEXT, acord_govern_code TEXT,
  is_active BOOLEAN, total_count BIGINT
) LANGUAGE plpgsql STABLE
SECURITY DEFINER SET search_path = '' SET statement_timeout = '10s'
AS $$
DECLARE
  v_search TEXT;
  v_total BIGINT;
BEGIN
  IF p_search IS NOT NULL AND length(trim(p_search)) >= 2 THEN
    v_search := '%' || replace(replace(trim(upper(p_search)), '%', '~%'), '_', '~_') || '%';
  ELSE
    v_search := NULL;
  END IF;

  SELECT COUNT(DISTINCT p.id) INTO v_total
  FROM public.politicians p
  JOIN public.politician_positions pp ON pp.politician_id = p.id
  WHERE pp.appointing_party = p_party
    AND pp.end_date IS NULL
    AND pp.source IN ('retribucions', 'activitats', 'gobierto', 'directius_publics')
    AND (v_search IS NULL OR p.name_normalized LIKE v_search ESCAPE '~');

  RETURN QUERY
  SELECT p.id, p.name, p.peer_group,
    pp.position, pp.department,
    e.name, e.slug,
    pp.salary_eur,
    COALESCE(e.total_public_funds, 0),
    g.name, pp.appointment_source, pp.acord_govern_code,
    p.is_active, v_total
  FROM public.politicians p
  JOIN public.politician_positions pp ON pp.politician_id = p.id
  LEFT JOIN public.entities e ON e.id = pp.entity_id
  LEFT JOIN public.governments g ON g.id = pp.appointing_government_id
  WHERE pp.appointing_party = p_party
    AND pp.end_date IS NULL
    AND pp.source IN ('retribucions', 'activitats', 'gobierto', 'directius_publics')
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
-- 6. NEW: get_all_appointing_parties_summary() — For the /politics overview
-- --------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.get_all_appointing_parties_summary();
CREATE OR REPLACE FUNCTION public.get_all_appointing_parties_summary()
RETURNS TABLE(
  appointing_party TEXT,
  active_positions BIGINT,
  salary_mass NUMERIC,
  entities_controlled BIGINT,
  funds_managed NUMERIC
) LANGUAGE sql STABLE
SECURITY DEFINER SET search_path = '' SET statement_timeout = '10s'
AS $$
  SELECT
    pp.appointing_party,
    COUNT(DISTINCT pp.id)::BIGINT,
    ROUND(COALESCE(SUM(pp.salary_eur), 0)),
    COUNT(DISTINCT pp.entity_id) FILTER (WHERE pp.entity_id IS NOT NULL)::BIGINT,
    (SELECT COALESCE(SUM(e2.total_public_funds), 0)
     FROM public.entities e2
     WHERE e2.id IN (
       SELECT DISTINCT pp2.entity_id FROM public.politician_positions pp2
       WHERE pp2.appointing_party = pp.appointing_party
         AND pp2.end_date IS NULL AND pp2.entity_id IS NOT NULL
     ))
  FROM public.politician_positions pp
  WHERE pp.appointing_party IS NOT NULL
    AND pp.end_date IS NULL
    AND pp.source IN ('retribucions', 'activitats', 'gobierto', 'directius_publics')
  GROUP BY pp.appointing_party
  ORDER BY 2 DESC;
$$;
GRANT EXECUTE ON FUNCTION public.get_all_appointing_parties_summary() TO anon, authenticated;

-- --------------------------------------------------------------------------
-- Rollback:
-- DROP FUNCTION IF EXISTS public.get_all_appointing_parties_summary();
-- DROP FUNCTION IF EXISTS public.get_party_persons(TEXT, INTEGER, INTEGER, TEXT, TEXT);
-- DROP FUNCTION IF EXISTS public.get_party_government_breakdown(TEXT);
-- DROP FUNCTION IF EXISTS public.get_party_controlled_entities(TEXT, INTEGER, INTEGER);
-- DROP FUNCTION IF EXISTS public.get_party_positions_by_type(TEXT);
-- DROP FUNCTION IF EXISTS public.get_party_hub_stats(TEXT);
-- --------------------------------------------------------------------------
