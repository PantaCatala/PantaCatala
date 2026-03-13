-- RPC function: get graph data for top 100 entities with optional category filter
CREATE OR REPLACE FUNCTION get_top100_graph_v2(p_type TEXT DEFAULT NULL)
RETURNS JSON AS $$
DECLARE
  result JSON;
BEGIN
  WITH top100 AS (
    SELECT id, slug, name, total_amount, total_grants, menjometre_score, is_person
    FROM entities
    WHERE total_amount > 0
      AND (
        CASE
          WHEN p_type = 'fundacions' THEN name ILIKE '%FUNDACI%'
          WHEN p_type = 'tercer-sector' THEN is_tercer_sector = true
          WHEN p_type = 'observatoris' THEN is_observatory = true
          WHEN p_type = 'premsa' THEN is_premsa = true
          WHEN p_type = 'persones' THEN is_person = true
          ELSE is_person = false
        END
      )
    ORDER BY total_amount DESC
    LIMIT 100
  ),
  -- Entity-to-entity connections (from entity_connections table)
  ent_connections AS (
    SELECT
      e1.slug AS source_slug,
      e2.slug AS target_slug,
      ec.connection_type,
      ec.detail,
      ec.strength
    FROM entity_connections ec
    JOIN top100 e1 ON e1.id = ec.entity_id
    JOIN top100 e2 ON e2.id = ec.related_entity_id
  ),
  -- Top departments per entity (shared departments become connectors)
  dept_edges AS (
    SELECT
      t.slug AS entity_slug,
      g.department,
      SUM(g.amount) AS dept_amount,
      COUNT(*) AS dept_grants
    FROM grants g
    JOIN top100 t ON t.slug = g.entity_slug
    WHERE g.superseded IS NOT TRUE
      AND g.department IS NOT NULL
      AND g.department != ''
    GROUP BY t.slug, g.department
  ),
  -- Only departments funding 2+ of the top 100
  shared_depts AS (
    SELECT department
    FROM dept_edges
    GROUP BY department
    HAVING COUNT(DISTINCT entity_slug) >= 2
  ),
  donor_edges AS (
    SELECT de.entity_slug, de.department, de.dept_amount, de.dept_grants
    FROM dept_edges de
    JOIN shared_depts sd ON sd.department = de.department
  ),
  donor_nodes AS (
    SELECT
      sd.department AS name,
      COUNT(DISTINCT de.entity_slug) AS entity_count,
      SUM(de.dept_amount) AS total_funding
    FROM shared_depts sd
    JOIN dept_edges de ON de.department = sd.department
    GROUP BY sd.department
    ORDER BY COUNT(DISTINCT de.entity_slug) DESC
    LIMIT 50
  ),
  -- Person bridges: decision_makers appearing in 2+ top 100 entities
  person_links AS (
    SELECT
      t.slug AS entity_slug,
      trim(dm.person) AS person_name
    FROM top100 t
    JOIN entities e ON e.id = t.id
    CROSS JOIN LATERAL unnest(string_to_array(e.decision_makers, ',')) AS dm(person)
    WHERE e.decision_makers IS NOT NULL
      AND e.decision_makers != ''
      AND length(trim(dm.person)) > 5
  ),
  shared_persons AS (
    SELECT person_name
    FROM person_links
    GROUP BY person_name
    HAVING COUNT(DISTINCT entity_slug) >= 2
  ),
  person_edges AS (
    SELECT pl.entity_slug, pl.person_name
    FROM person_links pl
    JOIN shared_persons sp ON sp.person_name = pl.person_name
  ),
  person_nodes AS (
    SELECT
      sp.person_name AS name,
      COUNT(DISTINCT pl.entity_slug) AS entity_count
    FROM shared_persons sp
    JOIN person_links pl ON pl.person_name = sp.person_name
    GROUP BY sp.person_name
    ORDER BY COUNT(DISTINCT pl.entity_slug) DESC
    LIMIT 30
  )
  SELECT json_build_object(
    'entities', (SELECT json_agg(row_to_json(t)) FROM top100 t),
    'connections', (SELECT COALESCE(json_agg(row_to_json(c)), '[]'::json) FROM ent_connections c),
    'donors', (SELECT COALESCE(json_agg(row_to_json(d)), '[]'::json) FROM donor_nodes d),
    'donor_edges', (SELECT COALESCE(json_agg(row_to_json(de)), '[]'::json) FROM donor_edges de),
    'persons', (SELECT COALESCE(json_agg(row_to_json(p)), '[]'::json) FROM person_nodes p),
    'person_edges', (SELECT COALESCE(json_agg(row_to_json(pe)), '[]'::json) FROM person_edges pe)
  ) INTO result;

  RETURN result;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE;

GRANT EXECUTE ON FUNCTION get_top100_graph_v2(TEXT) TO anon, authenticated;
