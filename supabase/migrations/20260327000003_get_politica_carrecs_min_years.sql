-- Add p_min_years filter to get_politica_carrecs
-- Drop old overloads to avoid "not unique" ambiguity
DROP FUNCTION IF EXISTS public.get_politica_carrecs(integer, integer, text, text, text, text);
DROP FUNCTION IF EXISTS public.get_politica_carrecs(integer, integer, text, text, text, text, text, boolean);
-- Allows filtering politicians with accumulated_years >= threshold

CREATE OR REPLACE FUNCTION public.get_politica_carrecs(
  p_limit integer DEFAULT 50,
  p_offset integer DEFAULT 0,
  p_search text DEFAULT NULL::text,
  p_tipus text DEFAULT NULL::text,
  p_partit text DEFAULT NULL::text,
  p_sort text DEFAULT 'salary'::text,
  p_dept text DEFAULT NULL::text,
  p_only_active boolean DEFAULT true,
  p_min_years numeric DEFAULT NULL::numeric
)
RETURNS TABLE(
  politician_id uuid,
  politician_slug text,
  person_name text,
  "position" text,
  department text,
  entity_name text,
  entity_slug text,
  effective_party text,
  salary_eur numeric,
  accumulated_years numeric,
  total_public_funds_managed numeric,
  source text,
  is_active boolean,
  total_count bigint
)
LANGUAGE plpgsql
STABLE
AS $function$
DECLARE
  clean_search TEXT;
  source_filter TEXT[];
BEGIN
  IF p_search IS NOT NULL AND length(trim(p_search)) >= 2 THEN
    clean_search := replace(replace(
      lower(trim(p_search)),
      '%', '\%'
    ), '_', '\_');
  END IF;

  IF p_tipus = 'electes' THEN
    source_filter := ARRAY['parlament'];
  ELSIF p_tipus = 'nomenaments' THEN
    source_filter := ARRAY['activitats','retribucions'];
  ELSIF p_tipus = 'directius' THEN
    source_filter := ARRAY['gobierto','directius_publics'];
  ELSE
    source_filter := NULL;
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
    LEFT JOIN public.politician_positions pp
      ON pp.politician_id = p.id
      AND (source_filter IS NULL OR pp.source = ANY(source_filter))
      AND (p_dept IS NULL OR pp.department ~ ('\(' || p_dept || ' - Departament'))
    LEFT JOIN public.entities e ON e.id = pp.entity_id
    WHERE
      (
        source_filter IS NULL
          AND p.source = ANY(public.politica_sources())
        OR
        source_filter IS NOT NULL
          AND EXISTS (
            SELECT 1 FROM public.politician_positions pp2
            WHERE pp2.politician_id = p.id
              AND pp2.source = ANY(source_filter)
          )
      )
      AND (clean_search IS NULL OR p.name_normalized ILIKE '%' || clean_search || '%' ESCAPE '~')
      AND (p_partit IS NULL OR p.effective_party = p_partit)
      AND (NOT p_only_active OR p.is_active = TRUE)
      AND (
        p_dept IS NULL
        OR EXISTS (
          SELECT 1 FROM public.politician_positions pp3
          WHERE pp3.politician_id = p.id
            AND pp3.department ~ ('\(' || p_dept || ' - Departament')
        )
      )
      AND (p_min_years IS NULL OR COALESCE(p.accumulated_years, p.years_in_office) >= p_min_years)
    ORDER BY p.id,
      (pp.end_date IS NULL)::int DESC,
      pp.start_date DESC NULLS LAST,
      pp.salary_eur DESC NULLS LAST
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
$function$;
