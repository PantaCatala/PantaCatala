-- Add politician_slug to get_politica_carrecs RPC
-- Required for slug-based URL generation in CarrecsView
-- Must DROP first because return type changes

DROP FUNCTION IF EXISTS public.get_politica_carrecs(INTEGER, INTEGER, TEXT, TEXT, TEXT, TEXT);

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
  politician_slug TEXT,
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
      p.slug AS politician_slug,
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
    b.politician_slug,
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
