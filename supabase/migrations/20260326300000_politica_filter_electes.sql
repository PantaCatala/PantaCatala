-- Filter /politica RPCs to exclude electes_locals, diputacio_bcn, congreso
-- Uses centralized politica_sources() function from 20260326200000

-- ============================================================
-- RPC 1: Hub stats (hero section) — single-scan approach
-- ============================================================
CREATE OR REPLACE FUNCTION public.get_politica_hub_stats()
RETURNS TABLE(
  total_carrecs BIGINT,
  total_partits BIGINT,
  nomina_total_m NUMERIC,
  anys_mitja NUMERIC
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO ''
SET statement_timeout TO '3s'
AS $$
  SELECT
    COUNT(*)::BIGINT,
    COUNT(DISTINCT effective_party) FILTER (
      WHERE source = 'parlament' AND effective_party IS NOT NULL
    )::BIGINT,
    ROUND(SUM(salary_eur) FILTER (WHERE salary_eur > 0) / 1000000.0, 1),
    ROUND(AVG(COALESCE(accumulated_years, years_in_office))::numeric, 1)
  FROM public.politicians
  WHERE source = ANY(public.politica_sources());
$$;

GRANT EXECUTE ON FUNCTION public.get_politica_hub_stats() TO anon, authenticated;

-- ============================================================
-- RPC 2: Carrecs ranking — add base politica_sources() filter
-- ============================================================
CREATE OR REPLACE FUNCTION public.get_politica_carrecs(
  p_limit INTEGER DEFAULT 50,
  p_offset INTEGER DEFAULT 0,
  p_search TEXT DEFAULT NULL,
  p_tipus TEXT DEFAULT NULL,
  p_partit TEXT DEFAULT NULL,
  p_sort TEXT DEFAULT 'salary'
)
RETURNS TABLE(
  politician_id UUID,
  person_name TEXT,
  "position" TEXT,
  department TEXT,
  entity_name TEXT,
  entity_slug TEXT,
  effective_party TEXT,
  salary_eur NUMERIC,
  accumulated_years NUMERIC,
  total_public_funds_managed NUMERIC,
  source TEXT,
  is_active BOOLEAN,
  total_count BIGINT
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO ''
SET statement_timeout TO '5s'
AS $$
DECLARE
  clean_search TEXT;
  source_filter TEXT[];
BEGIN
  -- Sanitize search input
  IF p_search IS NOT NULL AND length(trim(p_search)) >= 2 THEN
    clean_search := replace(replace(
      upper(left(trim(p_search), 100)),
      '%', '~%'), '_', '~_');
  ELSE
    clean_search := NULL;
  END IF;

  -- Map tipus to source arrays (within politica scope only)
  IF p_tipus = 'electes' THEN
    source_filter := ARRAY['parlament'];
  ELSIF p_tipus = 'nomenaments' THEN
    source_filter := ARRAY['activitats','retribucions','historic_consellers','wikipedia'];
  ELSIF p_tipus = 'directius' THEN
    source_filter := ARRAY['gobierto','directius_publics'];
  ELSE
    source_filter := public.politica_sources();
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
      p.effective_party,
      COALESCE(pp.salary_eur, p.salary_eur) AS salary_eur,
      COALESCE(p.accumulated_years, p.years_in_office) AS accumulated_years,
      e.total_public_funds AS total_public_funds_managed,
      p.source,
      p.is_active
    FROM public.politicians p
    LEFT JOIN public.politician_positions pp ON pp.politician_id = p.id
    LEFT JOIN public.entities e ON e.id = pp.entity_id
    WHERE
      p.source = ANY(source_filter)
      AND (clean_search IS NULL OR p.name_normalized ILIKE '%' || clean_search || '%' ESCAPE '~')
      AND (p_partit IS NULL OR p.effective_party = p_partit)
    ORDER BY p.id, pp.salary_eur DESC NULLS LAST
  )
  SELECT
    b.politician_id,
    b.person_name,
    b.position,
    b.department,
    b.entity_name,
    b.entity_slug,
    b.effective_party,
    b.salary_eur,
    b.accumulated_years,
    b.total_public_funds_managed,
    b.source,
    b.is_active,
    count(*) OVER() AS total_count
  FROM base b
  ORDER BY
    CASE WHEN p_sort = 'salary' THEN b.salary_eur END DESC NULLS LAST,
    CASE WHEN p_sort = 'years' THEN b.accumulated_years END DESC NULLS LAST,
    CASE WHEN p_sort = 'funds' THEN b.total_public_funds_managed END DESC NULLS LAST,
    CASE WHEN p_sort = 'name' THEN b.person_name END ASC NULLS LAST,
    b.salary_eur DESC NULLS LAST
  LIMIT LEAST(GREATEST(p_limit, 1), 200)
  OFFSET GREATEST(p_offset, 0);
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_politica_carrecs(INTEGER, INTEGER, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;

-- ============================================================
-- RPC 3: Party ranking — add politica_sources() filter
-- ============================================================
CREATE OR REPLACE FUNCTION public.get_politica_partits()
RETURNS TABLE(
  party TEXT,
  total_count BIGINT,
  electes_count BIGINT,
  nomenaments_count BIGINT,
  directius_count BIGINT,
  avg_years NUMERIC,
  avg_salary NUMERIC,
  total_salary_mass NUMERIC,
  entity_slug TEXT
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO ''
SET statement_timeout TO '3s'
AS $$
  SELECT
    p.effective_party AS party,
    COUNT(*)::BIGINT AS total_count,
    COUNT(*) FILTER (WHERE p.source = 'parlament')::BIGINT AS electes_count,
    COUNT(*) FILTER (WHERE p.source IN ('activitats','retribucions','historic_consellers','wikipedia'))::BIGINT AS nomenaments_count,
    COUNT(*) FILTER (WHERE p.source IN ('gobierto','directius_publics'))::BIGINT AS directius_count,
    ROUND(AVG(COALESCE(p.accumulated_years, p.years_in_office))::numeric, 1) AS avg_years,
    ROUND(AVG(p.salary_eur) FILTER (WHERE p.salary_eur > 0)::numeric, 0) AS avg_salary,
    ROUND(SUM(p.salary_eur)::numeric, 0) AS total_salary_mass,
    ps.entity_slug
  FROM public.politicians p
  LEFT JOIN public.party_scores ps ON ps.party = p.effective_party
  WHERE p.effective_party IS NOT NULL
    AND p.source = ANY(public.politica_sources())
  GROUP BY p.effective_party, ps.entity_slug
  ORDER BY total_count DESC;
$$;

GRANT EXECUTE ON FUNCTION public.get_politica_partits() TO anon, authenticated;

-- ============================================================
-- RPC 4: Appointees by year — add electes_locals to exclusion
-- ============================================================
CREATE OR REPLACE FUNCTION public.appointees_by_year_and_govern()
RETURNS TABLE(year int, govern text, count bigint)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO ''
SET statement_timeout TO '3s'
AS $$
  SELECT
    EXTRACT(YEAR FROM pp.start_date)::int AS year,
    CASE
      WHEN pp.start_date < '2016-01-14' THEN 'Mas (CiU)'
      WHEN pp.start_date < '2018-05-29' THEN 'Puigdemont (JxSí)'
      WHEN pp.start_date < '2021-05-26' THEN 'Torra/Aragonès (JxCat-ERC)'
      WHEN pp.start_date < '2024-08-12' THEN 'Aragonès (ERC-Junts)'
      ELSE 'Illa (PSC-Comuns)'
    END AS govern,
    COUNT(DISTINCT pp.politician_id) AS count
  FROM public.politician_positions pp
  WHERE pp.start_date IS NOT NULL
    AND pp.source = ANY(public.politica_sources())
    AND EXTRACT(YEAR FROM pp.start_date) >= 2016
  GROUP BY 1, 2
  ORDER BY 1, 3 DESC;
$$;

GRANT EXECUTE ON FUNCTION public.appointees_by_year_and_govern() TO anon, authenticated;

-- Run ANALYZE for query planner stats
ANALYZE public.politicians;
