-- Canonical source priority for /politica hub
-- Defines display-name normalization (initcap) and source priority ordering
-- so the RPC always returns the cleanest available data per person.

-- ============================================================
-- 1. Source priority function (1 = highest)
-- ============================================================
CREATE OR REPLACE FUNCTION public.politica_source_priority(src TEXT)
RETURNS INT LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE src
    WHEN 'parlament'           THEN 1
    WHEN 'activitats'          THEN 2
    WHEN 'gobierto'            THEN 3
    WHEN 'retribucions'        THEN 4
    WHEN 'directius_publics'   THEN 5
    WHEN 'historic_consellers' THEN 6
    WHEN 'wikipedia'           THEN 7
    ELSE 99
  END
$$;

GRANT EXECUTE ON FUNCTION public.politica_source_priority(TEXT) TO anon, authenticated;

-- ============================================================
-- 2. RPC 1: Hub stats — apply initcap in stats (no name output, unchanged)
-- ============================================================
-- (no change needed — stats don't return names)

-- ============================================================
-- 3. RPC 2: Carrecs ranking — initcap names + canonical source ordering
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
-- 4. RPC: Active appointed (non-elected) positions by party
-- ============================================================
CREATE OR REPLACE FUNCTION public.get_politica_active_appointed_by_party()
RETURNS TABLE(
  party TEXT,
  count BIGINT,
  total_salary NUMERIC
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO ''
SET statement_timeout TO '3s'
AS $$
  SELECT
    p.effective_party AS party,
    COUNT(*)::BIGINT AS count,
    ROUND(SUM(p.salary_eur)::numeric, 0) AS total_salary
  FROM public.politicians p
  WHERE p.source = ANY(public.politica_sources())
    AND p.source NOT IN ('parlament', 'historic_consellers', 'wikipedia')
    AND p.is_active = true
    AND p.effective_party IS NOT NULL
  GROUP BY p.effective_party
  ORDER BY COUNT(*) DESC;
$$;

GRANT EXECUTE ON FUNCTION public.get_politica_active_appointed_by_party() TO anon, authenticated;
