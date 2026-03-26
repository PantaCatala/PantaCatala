-- Xarxa filters: get_top_contacts_v4 with 5 filter parameters
-- + get_xarxa_comarques helper for dropdown

BEGIN;

DROP FUNCTION IF EXISTS get_top_contacts_v4(INT, INT, TEXT, BOOLEAN, TEXT, TEXT, INT, TEXT);

CREATE FUNCTION get_top_contacts_v4(
  lim INT DEFAULT 50,
  p_offset INT DEFAULT 0,
  p_search TEXT DEFAULT NULL,
  p_is_politician BOOLEAN DEFAULT NULL,
  p_party TEXT DEFAULT NULL,
  p_source TEXT DEFAULT NULL,
  p_min_entities INT DEFAULT 2,
  p_comarca TEXT DEFAULT NULL
)
RETURNS TABLE(
  person_name TEXT,
  entity_count BIGINT,
  total_connections BIGINT,
  max_strength INT,
  total_amount NUMERIC,
  entity_slugs TEXT[],
  entity_names TEXT[],
  party TEXT,
  is_politician BOOLEAN,
  total_count BIGINT
)
LANGUAGE sql SECURITY DEFINER STABLE
SET search_path = ''
SET statement_timeout = '10s'
AS $$
WITH filtered_persons AS (
  SELECT p.id, p.name_display, p.name_normalized
  FROM public.persons p
  WHERE length(p.name_normalized) > 5
    AND (p_search IS NULL OR p.name_normalized ILIKE '%' || upper(p_search) || '%')
    AND (p_is_politician IS NULL
      OR (p_is_politician = TRUE AND EXISTS (
        SELECT 1 FROM public.politicians pol WHERE pol.person_id = p.id
      ))
      OR (p_is_politician = FALSE AND NOT EXISTS (
        SELECT 1 FROM public.politicians pol WHERE pol.person_id = p.id
      ))
    )
    AND (p_party IS NULL OR EXISTS (
      SELECT 1 FROM public.politicians pol
      WHERE pol.person_id = p.id AND pol.party = p_party
    ))
),
ranked AS (
  SELECT
    fp.id,
    fp.name_display,
    COUNT(DISTINCT per.entity_id) AS entity_count,
    COALESCE(SUM(DISTINCT e.total_public_funds), 0) AS total_amount,
    array_agg(DISTINCT e.slug ORDER BY e.slug) AS entity_slugs,
    array_agg(DISTINCT e.name ORDER BY e.name) AS entity_names,
    (SELECT pol.party FROM public.politicians pol WHERE pol.person_id = fp.id LIMIT 1) AS party,
    EXISTS (SELECT 1 FROM public.politicians pol WHERE pol.person_id = fp.id) AS is_politician
  FROM filtered_persons fp
  JOIN public.person_entity_roles per ON per.person_id = fp.id
    AND (p_source IS NULL OR per.source = p_source)
  JOIN public.entities e ON e.id = per.entity_id
    AND (p_comarca IS NULL OR e.comarca = p_comarca)
  GROUP BY fp.id, fp.name_display
  HAVING COUNT(DISTINCT per.entity_id) >= p_min_entities
),
counted AS (
  SELECT COUNT(*) AS cnt FROM ranked
)
SELECT
  r.name_display AS person_name,
  r.entity_count,
  r.entity_count AS total_connections,
  r.entity_count::INT AS max_strength,
  r.total_amount,
  r.entity_slugs,
  r.entity_names,
  r.party,
  r.is_politician,
  c.cnt AS total_count
FROM ranked r
CROSS JOIN counted c
ORDER BY r.total_amount DESC, r.entity_count DESC
OFFSET p_offset
LIMIT lim;
$$;

GRANT EXECUTE ON FUNCTION get_top_contacts_v4(INT, INT, TEXT, BOOLEAN, TEXT, TEXT, INT, TEXT) TO anon, authenticated;

-- Comarques list for dropdown
DROP FUNCTION IF EXISTS get_xarxa_comarques();
CREATE FUNCTION get_xarxa_comarques()
RETURNS TABLE(comarca TEXT)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT DISTINCT e.comarca
  FROM public.entities e
  WHERE e.comarca IS NOT NULL
  ORDER BY e.comarca;
$$;

GRANT EXECUTE ON FUNCTION get_xarxa_comarques() TO anon, authenticated;

COMMIT;
