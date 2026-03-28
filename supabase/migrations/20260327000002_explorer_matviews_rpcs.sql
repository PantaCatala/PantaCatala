-- Migration: Explorer matviews + RPCs (no CONCURRENTLY indexes — see 20260327000002b)
-- Purpose: power /explorer individual-records page and CPV filter on /contractes

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. CPV options matview
--    Group on cpv_code ONLY — descriptions are per-contract free text.
--    Use mode() to pick the most common description for display.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE MATERIALIZED VIEW IF NOT EXISTS public.mv_explorer_cpv_options AS
SELECT
  cpv_code,
  mode() WITHIN GROUP (ORDER BY description) AS cpv_description,
  COUNT(*)        AS contract_count,
  SUM(amount)     AS total_amount
FROM public.contracts
WHERE superseded IS NOT TRUE
  AND cpv_code IS NOT NULL
GROUP BY cpv_code
ORDER BY SUM(amount) DESC;

-- Required for REFRESH CONCURRENTLY
CREATE UNIQUE INDEX ON public.mv_explorer_cpv_options (cpv_code);
GRANT SELECT ON public.mv_explorer_cpv_options TO anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. search_grants_records — paginated individual grant records
--    Security: is_anonymized filter, ILIKE escaping, p_limit capped at 100
--    Ordering: (grant_year DESC, id DESC) — compound keyset cursor
-- ─────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.search_grants_records(
  p_search          TEXT    DEFAULT NULL,
  p_department      TEXT    DEFAULT NULL,
  p_finalitat       TEXT    DEFAULT NULL,
  p_year            INT     DEFAULT NULL,
  p_min_amount      NUMERIC DEFAULT NULL,
  p_max_amount      NUMERIC DEFAULT NULL,
  -- Compound keyset cursor: (year, id) not bare UUID (UUID v4 is random, not ordered)
  p_cursor_year     INT     DEFAULT NULL,
  p_cursor_id       UUID    DEFAULT NULL,
  p_limit           INT     DEFAULT 50
)
RETURNS TABLE (
  id              UUID,
  entity_id       UUID,
  entity_slug     TEXT,
  entity_name     TEXT,
  entity_cif      TEXT,
  department      TEXT,
  finalitat       TEXT,
  grant_year      INT,
  amount          NUMERIC,
  convocatoria    TEXT,
  instrument_type TEXT,
  raisc_clau      TEXT
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET statement_timeout = '30s'
SET search_path = ''
AS $$
DECLARE
  v_search_escaped TEXT;
  v_limit          INT;
BEGIN
  -- Cap limit: 1..100 (browser clients). Export uses separate uncapped function.
  v_limit := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100);

  -- Length guard: ignore searches > 200 chars
  IF p_search IS NOT NULL AND length(p_search) > 200 THEN
    p_search := NULL;
  END IF;

  -- Escape LIKE metacharacters to prevent DoS via crafted wildcard patterns
  -- Guard against NULL explicitly (p_search may have been nulled by the length check above)
  v_search_escaped := CASE
    WHEN p_search IS NULL THEN NULL
    ELSE replace(replace(replace(p_search, '\', '\\'), '%', '\%'), '_', '\_')
  END;

  RETURN QUERY
  SELECT
    g.id,
    g.entity_id,
    g.entity_slug,
    e.name       AS entity_name,
    e.cif        AS entity_cif,
    g.department,
    g.finalitat_rais AS finalitat,
    g.grant_year,
    g.amount,
    g.convocatoria,
    g.instrument_type,
    g.raisc_clau
  FROM public.grants g
  JOIN public.entities e ON e.id = g.entity_id
  WHERE g.superseded IS NOT TRUE
    AND e.is_anonymized IS NOT TRUE           -- GDPR: never expose anonymized entities
    -- Compound keyset pagination: skip if BOTH cursor params are NULL (first page)
    AND (
      (p_cursor_year IS NULL AND p_cursor_id IS NULL)
      OR (g.grant_year < p_cursor_year)
      OR (g.grant_year = p_cursor_year AND g.id < p_cursor_id)
    )
    AND (p_department IS NULL OR g.department = p_department)
    AND (p_finalitat   IS NULL OR g.finalitat_rais = p_finalitat)
    AND (p_year        IS NULL OR g.grant_year = p_year)
    AND (p_min_amount  IS NULL OR g.amount >= p_min_amount)
    AND (p_max_amount  IS NULL OR g.amount <= p_max_amount)
    AND (
      p_search IS NULL
      OR e.name ILIKE '%' || v_search_escaped || '%' ESCAPE '\'
      OR e.cif  = upper(p_search)
    )
  ORDER BY g.grant_year DESC, g.id DESC   -- deterministic, most-recent-first
  LIMIT v_limit;
END;
$$;

GRANT EXECUTE ON FUNCTION public.search_grants_records TO anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. search_contracts_records — paginated individual contract records
--    Same security controls as search_grants_records
-- ─────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.search_contracts_records(
  p_search         TEXT    DEFAULT NULL,
  p_organ          TEXT    DEFAULT NULL,
  p_cpv            TEXT    DEFAULT NULL,
  p_procedure      TEXT    DEFAULT NULL,
  p_contract_type  TEXT    DEFAULT NULL,
  p_year           INT     DEFAULT NULL,
  p_min_amount     NUMERIC DEFAULT NULL,
  p_max_amount     NUMERIC DEFAULT NULL,
  p_cursor_year    INT     DEFAULT NULL,
  p_cursor_id      UUID    DEFAULT NULL,
  p_limit          INT     DEFAULT 50
)
RETURNS TABLE (
  id              UUID,
  entity_id       UUID,
  entity_slug     TEXT,
  entity_name     TEXT,
  entity_cif      TEXT,
  organ           TEXT,
  cpv_code        TEXT,
  cpv_description TEXT,
  contract_type   TEXT,
  procedure_type  TEXT,
  num_bidders     INT,
  contract_year   INT,
  amount          NUMERIC,
  publication_url TEXT
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET statement_timeout = '30s'
SET search_path = ''
AS $$
DECLARE
  v_search_escaped TEXT;
  v_limit          INT;
BEGIN
  v_limit := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100);

  IF p_search IS NOT NULL AND length(p_search) > 200 THEN
    p_search := NULL;
  END IF;

  -- Guard against NULL explicitly (p_search may have been nulled by the length check above)
  v_search_escaped := CASE
    WHEN p_search IS NULL THEN NULL
    ELSE replace(replace(replace(p_search, '\', '\\'), '%', '\%'), '_', '\_')
  END;

  RETURN QUERY
  SELECT
    c.id,
    c.entity_id,
    c.entity_slug,
    e.name        AS entity_name,
    e.cif         AS entity_cif,
    c.organ,
    c.cpv_code,
    cpv.cpv_description,
    c.contract_type,
    c.procedure_type,
    c.num_bidders,
    c.contract_year,
    c.amount,
    c.publication_url
  FROM public.contracts c
  JOIN public.entities e ON e.id = c.entity_id
  LEFT JOIN public.mv_explorer_cpv_options cpv ON cpv.cpv_code = c.cpv_code
  WHERE c.superseded IS NOT TRUE
    AND e.is_anonymized IS NOT TRUE
    AND (
      (p_cursor_year IS NULL AND p_cursor_id IS NULL)
      OR (c.contract_year < p_cursor_year)
      OR (c.contract_year = p_cursor_year AND c.id < p_cursor_id)
    )
    AND (p_organ         IS NULL OR c.organ = p_organ)
    AND (p_cpv           IS NULL OR c.cpv_code = p_cpv)
    AND (p_procedure     IS NULL OR c.procedure_type = p_procedure)
    AND (p_contract_type IS NULL OR c.contract_type = p_contract_type)
    AND (p_year          IS NULL OR c.contract_year = p_year)
    AND (p_min_amount    IS NULL OR c.amount >= p_min_amount)
    AND (p_max_amount    IS NULL OR c.amount <= p_max_amount)
    AND (
      p_search IS NULL
      OR e.name ILIKE '%' || v_search_escaped || '%' ESCAPE '\'
      OR e.cif  = upper(p_search)
    )
  ORDER BY c.contract_year DESC, c.id DESC
  LIMIT v_limit;
END;
$$;

GRANT EXECUTE ON FUNCTION public.search_contracts_records TO anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. get_cpv_options — CPV dropdown (top 200 by contract volume)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.get_cpv_options()
RETURNS TABLE (cpv_code TEXT, cpv_description TEXT, contract_count BIGINT)
LANGUAGE sql STABLE SECURITY DEFINER
SET statement_timeout = '5s'
SET search_path = ''
AS $$
  SELECT cpv_code, cpv_description, contract_count
  FROM public.mv_explorer_cpv_options
  ORDER BY contract_count DESC
  LIMIT 200;
$$;

GRANT EXECUTE ON FUNCTION public.get_cpv_options TO anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. Modify search_contracts_entities — add p_cpv parameter
--    Preserves existing signature; new param defaults to NULL (backward compatible)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.search_contracts_entities(
  p_organ     TEXT    DEFAULT NULL,
  p_procedure TEXT    DEFAULT NULL,
  p_cpv       TEXT    DEFAULT NULL,   -- NEW: CPV code filter
  p_sort      TEXT    DEFAULT 'total_amount',
  p_ascending BOOLEAN DEFAULT FALSE,
  p_limit     INT     DEFAULT 50,
  p_offset    INT     DEFAULT 0
)
RETURNS TABLE (
  entity_id            UUID,
  slug                 TEXT,
  name                 TEXT,
  cif                  TEXT,
  matched_amount       NUMERIC,
  matched_contracts    BIGINT,
  municipality         TEXT,
  primary_contract_type TEXT,
  menjometre_score     NUMERIC,
  total_count          BIGINT
)
LANGUAGE sql STABLE SECURITY DEFINER
SET statement_timeout = '30s'
SET search_path = ''
AS $$
WITH filtered AS (
  SELECT c.entity_id, SUM(c.amount) AS total_amount, COUNT(*) AS total_contracts
  FROM public.contracts c
  WHERE c.superseded IS NOT TRUE AND c.entity_id IS NOT NULL
    AND (p_organ     IS NULL OR c.organ = p_organ)
    AND (p_procedure IS NULL OR c.procedure_type = p_procedure)
    AND (p_cpv       IS NULL OR c.cpv_code = p_cpv)
  GROUP BY c.entity_id
  HAVING SUM(c.amount) > 0
),
with_entities AS (
  SELECT f.entity_id, e.slug, e.name, e.cif,
         f.total_amount AS matched_amount, f.total_contracts AS matched_contracts,
         e.municipality, e.primary_contract_type,
         e.menjometre_score,
         COUNT(*) OVER() AS total_count
  FROM filtered f
  JOIN public.entities e ON e.id = f.entity_id
  WHERE e.is_anonymized IS NOT TRUE
)
SELECT * FROM with_entities
ORDER BY
  CASE WHEN p_sort='total_amount'   AND NOT p_ascending THEN matched_amount   END DESC NULLS LAST,
  CASE WHEN p_sort='total_amount'   AND     p_ascending THEN matched_amount   END ASC  NULLS LAST,
  CASE WHEN p_sort='total_contracts' AND NOT p_ascending THEN matched_contracts END DESC NULLS LAST,
  CASE WHEN p_sort='total_contracts' AND     p_ascending THEN matched_contracts END ASC  NULLS LAST,
  CASE WHEN p_sort='name'           AND     p_ascending THEN name              END ASC  NULLS LAST,
  CASE WHEN p_sort='name'           AND NOT p_ascending THEN name              END DESC NULLS LAST
LIMIT p_limit OFFSET p_offset;
$$;

GRANT EXECUTE ON FUNCTION public.search_contracts_entities TO anon, authenticated;

-- Reload PostgREST schema cache after signature change
NOTIFY pgrst, 'reload schema';

-- ─────────────────────────────────────────────────────────────────────────────
-- 6. Ensure mv_department_options + mv_finalitat_options exist
--    (May already exist from prior ad-hoc setup; IF NOT EXISTS is idempotent)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE MATERIALIZED VIEW IF NOT EXISTS public.mv_department_options AS
SELECT
  department,
  COUNT(*)        AS grant_count,
  SUM(amount)     AS total_amount
FROM public.grants
WHERE superseded IS NOT TRUE
  AND department IS NOT NULL
GROUP BY department
ORDER BY SUM(amount) DESC;

CREATE UNIQUE INDEX IF NOT EXISTS mv_department_options_dept_idx ON public.mv_department_options (department);
GRANT SELECT ON public.mv_department_options TO anon, authenticated;

CREATE MATERIALIZED VIEW IF NOT EXISTS public.mv_finalitat_options AS
SELECT
  finalitat_rais AS finalitat,
  COUNT(*)       AS grant_count,
  SUM(amount)    AS total_amount
FROM public.grants
WHERE superseded IS NOT TRUE
  AND finalitat_rais IS NOT NULL
GROUP BY finalitat_rais
ORDER BY SUM(amount) DESC;

CREATE UNIQUE INDEX IF NOT EXISTS mv_finalitat_options_finalitat_idx ON public.mv_finalitat_options (finalitat);
GRANT SELECT ON public.mv_finalitat_options TO anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 7. Fix get_department_options + get_finalitat_options to use matviews
--    (Previously scanned 19.5M rows live — now sub-5ms)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.get_department_options()
RETURNS TABLE(department text, grant_count bigint, total_amount numeric)
LANGUAGE sql STABLE SECURITY DEFINER
SET statement_timeout = '5s'
SET search_path = ''
AS $$
  SELECT department, grant_count, total_amount
  FROM public.mv_department_options
  ORDER BY total_amount DESC;
$$;

CREATE OR REPLACE FUNCTION public.get_finalitat_options()
RETURNS TABLE(finalitat text, grant_count bigint, total_amount numeric)
LANGUAGE sql STABLE SECURITY DEFINER
SET statement_timeout = '5s'
SET search_path = ''
AS $$
  SELECT finalitat, grant_count, total_amount
  FROM public.mv_finalitat_options
  ORDER BY total_amount DESC;
$$;

GRANT EXECUTE ON FUNCTION public.get_department_options TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_finalitat_options TO anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 8. Matviews for contract organ/procedure options
--    (get_contract_organ_options was doing a 3.2s live scan of 1.5M rows)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE MATERIALIZED VIEW IF NOT EXISTS public.mv_contract_organ_options AS
SELECT
  organ,
  COUNT(*)    AS contract_count,
  SUM(amount) AS total_amount
FROM public.contracts
WHERE superseded IS NOT TRUE
  AND organ IS NOT NULL
GROUP BY organ
ORDER BY SUM(amount) DESC;

CREATE UNIQUE INDEX IF NOT EXISTS mv_contract_organ_options_idx ON public.mv_contract_organ_options (organ);
GRANT SELECT ON public.mv_contract_organ_options TO anon, authenticated;

CREATE MATERIALIZED VIEW IF NOT EXISTS public.mv_contract_procedure_options AS
SELECT
  procedure_type,
  COUNT(*)    AS contract_count,
  SUM(amount) AS total_amount
FROM public.contracts
WHERE superseded IS NOT TRUE
  AND procedure_type IS NOT NULL
GROUP BY procedure_type
ORDER BY SUM(amount) DESC;

CREATE UNIQUE INDEX IF NOT EXISTS mv_contract_procedure_options_idx ON public.mv_contract_procedure_options (procedure_type);
GRANT SELECT ON public.mv_contract_procedure_options TO anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 9. Fix get_contract_organ_options + get_contract_procedure_options to use matviews
-- ─────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.get_contract_organ_options()
RETURNS TABLE(organ text, contract_count bigint, total_amount numeric)
LANGUAGE sql STABLE SECURITY DEFINER
SET statement_timeout = '5s'
SET search_path = ''
AS $$
  SELECT organ, contract_count, total_amount
  FROM public.mv_contract_organ_options
  ORDER BY total_amount DESC;
$$;

CREATE OR REPLACE FUNCTION public.get_contract_procedure_options()
RETURNS TABLE(procedure_type text, contract_count bigint, total_amount numeric)
LANGUAGE sql STABLE SECURITY DEFINER
SET statement_timeout = '5s'
SET search_path = ''
AS $$
  SELECT procedure_type, contract_count, total_amount
  FROM public.mv_contract_procedure_options
  ORDER BY total_amount DESC;
$$;

GRANT EXECUTE ON FUNCTION public.get_contract_organ_options TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_contract_procedure_options TO anon, authenticated;
