-- Position normalization helper for grouping gender/wording variants
-- "Direcció general" / "Director/a general" / "Director general" → DIRECTOR GENERAL
CREATE OR REPLACE FUNCTION normalize_position_key(pos TEXT)
RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
  SELECT REGEXP_REPLACE(TRIM(
    REPLACE(
    REPLACE(
    REPLACE(
    REPLACE(
    REPLACE(
    REPLACE(
    REPLACE(
    REPLACE(
    REPLACE(
    REPLACE(
    REGEXP_REPLACE(
    REGEXP_REPLACE(
      UPPER(TRIM(pos)),
      '/A+ ', ' ', 'g'
    ),
      '/A+$', ''
    ),
      'DIRECCIÓ GENERAL', 'DIRECTOR GENERAL'),
      'DIRECCIÓ ', 'DIRECTOR '),
      'DIRECTORA ', 'DIRECTOR '),
      'ADMINISTRADORA', 'ADMINISTRADOR'),
      'SECRETÀRIA ', 'SECRETARI '),
      'GERÈNCIA', 'GERENT'),
      'CODIRECCIÓ', 'CODIRECTOR'),
      'CODIRECTORA', 'CODIRECTOR'),
      'GERENTA', 'GERENT'),
      'RECTORA', 'RECTOR')
  ), '\s+', ' ', 'g')
$$;

-- Grouped executive compensations RPC
-- Groups by normalized (position, person_name) and returns the most recent compensation + year range
-- Uses normalize_position_key() to merge gender/wording variants
CREATE OR REPLACE FUNCTION get_executive_compensations_grouped(p_entity_id UUID)
RETURNS TABLE(
  person_name TEXT,
  "position" TEXT,
  annual_compensation NUMERIC,
  min_year INT,
  max_year INT,
  record_count INT
)
LANGUAGE sql STABLE AS $$
  SELECT
    -- Best display name: prefer non-null, pick from most recent record
    (ARRAY_AGG(ec.person_name ORDER BY ec.grant_date DESC NULLS LAST)
      FILTER (WHERE ec.person_name IS NOT NULL AND TRIM(ec.person_name) != '')
    )[1] AS person_name,
    -- Best display position: from most recent record
    (ARRAY_AGG(ec.position ORDER BY ec.grant_date DESC NULLS LAST))[1] AS position,
    -- Most recent compensation amount
    (ARRAY_AGG(ec.annual_compensation ORDER BY ec.grant_date DESC NULLS LAST))[1] AS annual_compensation,
    EXTRACT(YEAR FROM MIN(ec.grant_date))::INT AS min_year,
    EXTRACT(YEAR FROM MAX(ec.grant_date))::INT AS max_year,
    COUNT(*)::INT AS record_count
  FROM executive_compensations ec
  WHERE ec.entity_id = p_entity_id AND ec.annual_compensation > 0
  GROUP BY
    UPPER(TRIM(COALESCE(NULLIF(TRIM(ec.person_name), ''), '__ANON__'))),
    normalize_position_key(ec.position)
  ORDER BY annual_compensation DESC;
$$;

-- Grant access
GRANT EXECUTE ON FUNCTION normalize_position_key(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION get_executive_compensations_grouped(UUID) TO anon, authenticated;
