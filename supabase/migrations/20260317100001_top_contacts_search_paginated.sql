-- get_top_contacts_v3: search + pagination for /xarxa page
-- Uses persons table + person_entity_roles (not entity_connections)
-- Leverages idx_persons_trgm for ILIKE search

DROP FUNCTION IF EXISTS get_top_contacts_v3(INT, INT, TEXT);

CREATE OR REPLACE FUNCTION get_top_contacts_v3(
  lim INT DEFAULT 50,
  p_offset INT DEFAULT 0,
  p_search TEXT DEFAULT NULL
)
RETURNS TABLE(
  person_name TEXT,
  entity_count BIGINT,
  total_connections BIGINT,
  max_strength INT,
  total_amount NUMERIC,
  entity_slugs TEXT[],
  entity_names TEXT[],
  total_count BIGINT
) AS $$
WITH filtered_persons AS (
  SELECT p.id, p.name_display, p.name_normalized
  FROM persons p
  WHERE length(p.name_normalized) > 5
    AND (p_search IS NULL OR p.name_normalized ILIKE '%' || upper(p_search) || '%')
),
ranked AS (
  SELECT
    fp.name_display,
    COUNT(DISTINCT per.entity_id) AS entity_count,
    COALESCE(SUM(e.total_public_funds), 0) AS total_amount,
    array_agg(DISTINCT e.slug ORDER BY e.slug) AS entity_slugs,
    array_agg(DISTINCT e.name ORDER BY e.name) AS entity_names
  FROM filtered_persons fp
  JOIN person_entity_roles per ON per.person_id = fp.id
  JOIN entities e ON e.id = per.entity_id
  GROUP BY fp.id, fp.name_display
  HAVING COUNT(DISTINCT per.entity_id) >= 2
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
  c.cnt AS total_count
FROM ranked r
CROSS JOIN counted c
ORDER BY r.entity_count DESC, r.total_amount DESC
OFFSET p_offset
LIMIT lim;
$$ LANGUAGE sql SECURITY DEFINER STABLE;

GRANT EXECUTE ON FUNCTION get_top_contacts_v3(INT, INT, TEXT) TO anon, authenticated;

-- Stats function for hero section (total people, entities, amount)
DROP FUNCTION IF EXISTS get_xarxa_stats();

CREATE OR REPLACE FUNCTION get_xarxa_stats()
RETURNS TABLE(
  total_people BIGINT,
  total_entities BIGINT,
  total_amount NUMERIC
) AS $$
  WITH multi_entity_persons AS (
    SELECT per.person_id, array_agg(DISTINCT per.entity_id) AS eids
    FROM person_entity_roles per
    JOIN persons p ON p.id = per.person_id
    WHERE length(p.name_normalized) > 5
    GROUP BY per.person_id
    HAVING COUNT(DISTINCT per.entity_id) >= 2
  )
  SELECT
    COUNT(*) AS total_people,
    (SELECT COUNT(DISTINCT eid) FROM multi_entity_persons, unnest(eids) AS eid) AS total_entities,
    (SELECT COALESCE(SUM(e.total_public_funds), 0) FROM entities e WHERE e.id IN (SELECT DISTINCT eid FROM multi_entity_persons, unnest(eids) AS eid)) AS total_amount
  FROM multi_entity_persons;
$$ LANGUAGE sql SECURITY DEFINER STABLE;

GRANT EXECUTE ON FUNCTION get_xarxa_stats() TO anon, authenticated;
