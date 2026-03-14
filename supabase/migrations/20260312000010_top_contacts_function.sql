-- RPC function: rank people who appear across multiple beneficiary entities
CREATE OR REPLACE FUNCTION get_top_contacts(lim INT DEFAULT 50)
RETURNS TABLE(
  person_name TEXT,
  entity_count BIGINT,
  total_connections BIGINT,
  max_strength INT,
  total_amount NUMERIC,
  entity_slugs TEXT[],
  entity_names TEXT[]
) AS $$
  SELECT
    ec.detail as person_name,
    COUNT(DISTINCT all_ids.eid) as entity_count,
    COUNT(*) as total_connections,
    MAX(ec.strength) as max_strength,
    (SELECT COALESCE(SUM(e2.total_amount), 0) FROM entities e2 WHERE e2.id IN (SELECT DISTINCT unnest FROM unnest(array_agg(DISTINCT ec.entity_id) || array_agg(DISTINCT ec.related_entity_id))) ) as total_amount,
    array_agg(DISTINCT e.slug ORDER BY e.slug) as entity_slugs,
    array_agg(DISTINCT e.name ORDER BY e.name) as entity_names
  FROM entity_connections ec
  CROSS JOIN LATERAL (
    VALUES (ec.entity_id), (ec.related_entity_id)
  ) AS all_ids(eid)
  JOIN entities e ON e.id = all_ids.eid
  WHERE ec.connection_type = 'shared_person'
    AND ec.detail NOT IN ('ALCALDESSA', 'ALCALDIA', 'JUNTA DIRECTIVA', 'FULL NAME', 'LAURA', 'ENRIC')
    AND length(ec.detail) > 5
  GROUP BY ec.detail
  HAVING COUNT(DISTINCT all_ids.eid) >= 2
  ORDER BY COUNT(DISTINCT all_ids.eid) DESC, MAX(ec.strength) DESC
  LIMIT lim;
$$ LANGUAGE sql SECURITY DEFINER STABLE;

GRANT EXECUTE ON FUNCTION get_top_contacts(INT) TO anon, authenticated;
