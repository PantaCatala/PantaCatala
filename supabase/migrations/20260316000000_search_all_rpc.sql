-- RPC function for unified search: entities + persons from network analysis
-- Returns entities (grants/contracts) and persons (shared_person connections)
-- in a single call for fast autocomplete

-- Trigram index on entity_connections.detail for fast person name ILIKE
CREATE INDEX IF NOT EXISTS idx_ec_detail_trgm
  ON entity_connections USING gin(detail gin_trgm_ops)
  WHERE connection_type = 'shared_person';

CREATE OR REPLACE FUNCTION search_all(p_query TEXT)
RETURNS TABLE(
  result_type TEXT,
  identifier TEXT,
  display_name TEXT,
  cif TEXT,
  amount NUMERIC,
  municipality TEXT,
  entity_count INT
)
LANGUAGE plpgsql STABLE SECURITY DEFINER AS $$
BEGIN
  -- CIF pattern: only entity search
  IF p_query ~ '^[A-Za-z][0-9]{2,7}[A-Za-z0-9]?$' THEN
    RETURN QUERY
    SELECT 'entity'::TEXT, COALESCE(e.cif, e.slug)::TEXT, e.name::TEXT, e.cif::TEXT,
           e.total_public_funds, e.municipality::TEXT, NULL::INT
    FROM entities e
    WHERE e.cif ILIKE p_query || '%' AND e.total_public_funds > 0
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
  ORDER BY e.total_public_funds DESC
  LIMIT 5;

  -- Person search from network analysis (top 3)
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
      AND ec.detail ILIKE '%' || p_query || '%'
    GROUP BY ec.detail
    ORDER BY cnt DESC
    LIMIT 3
  ) sub;
END;
$$;

-- Grant anon access
GRANT EXECUTE ON FUNCTION search_all(TEXT) TO anon;
