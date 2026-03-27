-- Migration: Make search_all resilient to special characters and accent-insensitive
-- Date: 2026-03-25
-- Fixes:
--   1. Escape ILIKE wildcards (%, _, \) in user input
--   2. Use unaccent() for accent-insensitive matching (fundacio → FUNDACIÓ)

CREATE OR REPLACE FUNCTION public.search_all(p_query text)
 RETURNS TABLE(result_type text, identifier text, display_name text, cif text, amount numeric, municipality text, entity_count integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET statement_timeout TO '30s'
AS $function$
DECLARE
  safe_query text;
BEGIN
  -- Escape ILIKE special characters and strip accents from the query
  safe_query := unaccent(
    replace(replace(replace(p_query, '\', '\\'), '%', '\%'), '_', '\_')
  );

  -- CIF pattern: only entity search (CIFs are always ASCII, no unaccent needed on column)
  IF p_query ~ '^[A-Za-z][0-9]{2,7}[A-Za-z0-9]?$' THEN
    RETURN QUERY
    SELECT 'entity'::TEXT, COALESCE(e.cif, e.slug)::TEXT, e.name::TEXT, e.cif::TEXT,
           e.total_public_funds, e.municipality::TEXT, NULL::INT
    FROM entities e
    WHERE e.cif ILIKE safe_query || '%' AND e.total_public_funds > 0
      AND e.is_anonymized = false
    ORDER BY e.total_public_funds DESC
    LIMIT 8;
    RETURN;
  END IF;

  -- Entity name search (top 5) — accent-insensitive
  RETURN QUERY
  SELECT 'entity'::TEXT, COALESCE(e.cif, e.slug)::TEXT, e.name::TEXT, e.cif::TEXT,
         e.total_public_funds, e.municipality::TEXT, NULL::INT
  FROM entities e
  WHERE unaccent(e.name) ILIKE '%' || safe_query || '%' AND e.total_public_funds > 0
    AND e.is_anonymized = false
  ORDER BY e.total_public_funds DESC
  LIMIT 5;

  -- Person search from network analysis (top 3) — accent-insensitive
  RETURN QUERY
  SELECT 'person'::TEXT, sub.person_name::TEXT, sub.person_name::TEXT,
         NULL::TEXT, NULL::NUMERIC, NULL::TEXT, sub.cnt::INT
  FROM (
    SELECT ec.detail AS person_name, COUNT(DISTINCT x) AS cnt
    FROM entity_connections ec
    CROSS JOIN LATERAL (
      VALUES (ec.entity_id), (ec.related_entity_id)
    ) AS t(x)
    WHERE ec.connection_type = 'shared_person'
      AND unaccent(ec.detail) ILIKE '%' || safe_query || '%'
    GROUP BY ec.detail
    ORDER BY cnt DESC
    LIMIT 3
  ) sub;
END;
$function$;
