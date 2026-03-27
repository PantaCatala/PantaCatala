-- Fix search_all RPC to use persons table (not entity_connections)
-- /xarxa was migrated to persons + person_entity_roles in 20260317000000.
-- search_all was still querying entity_connections.detail (old source) — persons not found.

CREATE OR REPLACE FUNCTION public.search_all(p_query text)
RETURNS TABLE(result_type text, identifier text, display_name text, cif text, amount numeric, municipality text, entity_count integer)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET statement_timeout TO '30s'
AS $function$
BEGIN
  -- CIF pattern: only entity search
  IF p_query ~ '^[A-Za-z][0-9]{2,7}[A-Za-z0-9]?$' THEN
    RETURN QUERY
    SELECT 'entity'::TEXT, COALESCE(e.cif, e.slug)::TEXT, e.name::TEXT, e.cif::TEXT,
           e.total_public_funds, e.municipality::TEXT, NULL::INT
    FROM entities e
    WHERE e.cif ILIKE p_query || '%' AND e.total_public_funds > 0
      AND e.is_anonymized = false
    ORDER BY e.total_public_funds DESC
    LIMIT 8;
    RETURN;
  END IF;

  -- Entity name search (top 5)
  RETURN QUERY
  SELECT 'entity'::TEXT, COALESCE(e.cif, e.slug)::TEXT, e.name::TEXT, e.cif::TEXT,
         e.total_public_funds, e.municipality::TEXT, NULL::INT
  FROM entities e
  WHERE e.name ILIKE '%' || p_query || '%' AND e.total_public_funds > 0
    AND e.is_anonymized = false
  ORDER BY e.total_public_funds DESC
  LIMIT 5;

  -- Person search from persons table (same source as /xarxa), top 3
  RETURN QUERY
  SELECT 'person'::TEXT, p.name_display::TEXT, p.name_display::TEXT,
         NULL::TEXT, NULL::NUMERIC, NULL::TEXT, COUNT(DISTINCT per.entity_id)::INT
  FROM persons p
  JOIN person_entity_roles per ON per.person_id = p.id
  WHERE length(p.name_normalized) > 5
    AND p.name_normalized ILIKE '%' || upper(p_query) || '%'
  GROUP BY p.id, p.name_display
  HAVING COUNT(DISTINCT per.entity_id) >= 2
  ORDER BY COUNT(DISTINCT per.entity_id) DESC
  LIMIT 3;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.search_all(TEXT) TO anon;
