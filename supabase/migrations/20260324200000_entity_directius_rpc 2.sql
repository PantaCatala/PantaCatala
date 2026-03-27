-- P1 Fix: Create get_entity_directius RPC for showing public sector directors on entity pages
-- Strips legal suffixes (", SA", ", SL") from entity name before ILIKE matching
-- Escapes ILIKE metacharacters to prevent wildcard injection

DROP FUNCTION IF EXISTS get_entity_directius(TEXT);

CREATE FUNCTION get_entity_directius(p_entity_name TEXT)
RETURNS TABLE(person_name TEXT, pos TEXT, salary_eur NUMERIC, dept TEXT)
LANGUAGE plpgsql STABLE AS $fn$
DECLARE
  clean_name TEXT;
  comma_pos INT;
BEGIN
  -- Strip legal suffix after last comma (", SA", ", SL", etc.)
  comma_pos := position(',' in p_entity_name);
  IF comma_pos > 0 THEN
    clean_name := TRIM(BOTH FROM left(p_entity_name, comma_pos - 1));
  ELSE
    clean_name := TRIM(BOTH FROM p_entity_name);
  END IF;

  -- Escape ILIKE metacharacters to prevent wildcard injection (using ~ as escape char)
  clean_name := replace(replace(clean_name, '%', '~%'), '_', '~_');

  -- Require minimum 5 chars to prevent overly broad matches
  IF length(clean_name) < 5 THEN
    RETURN;
  END IF;

  RETURN QUERY
    SELECT p.name, pp.position, pp.salary_eur, pp.department
    FROM politician_positions pp
    JOIN politicians p ON pp.politician_id = p.id
    WHERE pp.source = 'directius_publics'
      AND pp.department ILIKE '%' || clean_name || '%' ESCAPE '~'
    ORDER BY pp.salary_eur DESC NULLS LAST;
END;
$fn$;

GRANT EXECUTE ON FUNCTION get_entity_directius(TEXT) TO anon, authenticated;

-- Rollback: DROP FUNCTION IF EXISTS get_entity_directius(TEXT);
