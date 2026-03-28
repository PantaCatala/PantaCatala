-- Migration: Department detail pages RPCs + matviews
-- Purpose: power /subvencions/departament/[slug] pages
-- NOTE: slugify_department MUST be created before dept_grants_mv (blocking dependency)

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. slugify_department — simpler than slugify_organ (no abbrev expansion needed)
--    Note: Leading/trailing hyphens stripped by outermost regexp_replace
-- ─────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.slugify_department(input TEXT)
RETURNS TEXT
-- ⚠️  STABLE (not IMMUTABLE): unaccent() is STABLE in Postgres.
-- Using IMMUTABLE would cause incorrect query plan caching (see slugify_organ for same pattern).
LANGUAGE sql STABLE STRICT SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT lower(
    regexp_replace(
      regexp_replace(
        public.unaccent(input),
        '[^a-zA-Z0-9]+', '-', 'g'
      ),
      '^-|-$', '', 'g'   -- strip leading/trailing hyphens
    )
  );
$$;

GRANT EXECUTE ON FUNCTION public.slugify_department TO anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. dept_grants_mv — pre-aggregated department stats
--    Mirrors department_grants_mv filter: is_credit IS NOT TRUE
-- ─────────────────────────────────────────────────────────────────────────────
CREATE MATERIALIZED VIEW IF NOT EXISTS public.dept_grants_mv AS
SELECT
  department,
  public.slugify_department(department) AS dept_slug,
  COUNT(*)                               AS total_grants,
  SUM(amount)                            AS total_amount,
  COUNT(DISTINCT entity_id)              AS entity_count,
  MIN(grant_year)                        AS first_year,
  MAX(grant_year)                        AS last_year
FROM public.grants
WHERE superseded IS NOT TRUE
  AND department IS NOT NULL
  AND is_credit IS NOT TRUE
GROUP BY department;

-- Required for REFRESH CONCURRENTLY
CREATE UNIQUE INDEX ON public.dept_grants_mv (dept_slug);
GRANT SELECT ON public.dept_grants_mv TO anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. dept_entity_grants_mv — pre-aggregated (department × entity) totals
--    CRITICAL: get_dept_top_beneficiaris reads from this — NOT from 19.5M grants rows
--    IMPORTANT: JOIN with dept_grants_mv (398 rows) instead of calling slugify_department()
--    per row — calling unaccent() on 19.5M rows causes OOM/timeout on Supabase
-- ─────────────────────────────────────────────────────────────────────────────
CREATE MATERIALIZED VIEW IF NOT EXISTS public.dept_entity_grants_mv AS
SELECT
  d.dept_slug,
  g.entity_id,
  SUM(g.amount)  AS total_amount,
  COUNT(*)       AS total_grants
FROM public.grants g
JOIN public.dept_grants_mv d ON d.department = g.department
WHERE g.superseded IS NOT TRUE
  AND g.is_credit IS NOT TRUE
GROUP BY d.dept_slug, g.entity_id;

CREATE UNIQUE INDEX ON public.dept_entity_grants_mv (dept_slug, entity_id);
CREATE INDEX ON public.dept_entity_grants_mv (dept_slug, total_amount DESC);
GRANT SELECT ON public.dept_entity_grants_mv TO anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. get_dept_detail — header stats for a department page
-- ─────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.get_dept_detail(p_slug TEXT)
RETURNS TABLE (
  department   TEXT,
  dept_slug    TEXT,
  total_grants BIGINT,
  total_amount NUMERIC,
  entity_count BIGINT,
  first_year   INT,
  last_year    INT
)
LANGUAGE sql STABLE SECURITY DEFINER
SET statement_timeout = '5s'
SET search_path = ''
AS $$
  SELECT department, dept_slug, total_grants, total_amount,
         entity_count, first_year, last_year
  FROM public.dept_grants_mv
  WHERE dept_slug = p_slug;
$$;

GRANT EXECUTE ON FUNCTION public.get_dept_detail TO anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. get_dept_top_beneficiaris — top N entities for a department (from matview)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.get_dept_top_beneficiaris(
  p_slug  TEXT,
  p_limit INT DEFAULT 25
)
RETURNS TABLE (
  entity_id    UUID,
  slug         TEXT,
  name         TEXT,
  cif          TEXT,
  total_amount NUMERIC,
  total_grants BIGINT
)
LANGUAGE sql STABLE SECURITY DEFINER
SET statement_timeout = '5s'
SET search_path = ''
AS $$
  SELECT e.id, e.slug, e.name, e.cif,
         d.total_amount,
         d.total_grants
  FROM public.dept_entity_grants_mv d
  JOIN public.entities e ON e.id = d.entity_id
  WHERE d.dept_slug = p_slug
    AND e.is_anonymized IS NOT TRUE    -- GDPR: exclude anonymized entities
  ORDER BY d.total_amount DESC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 25), 1), 50);
$$;

GRANT EXECUTE ON FUNCTION public.get_dept_top_beneficiaris TO anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 6. get_dept_yearly_amounts — yearly bar chart data
-- ─────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.get_dept_yearly_amounts(p_slug TEXT)
RETURNS TABLE (year INT, total_amount NUMERIC)
LANGUAGE sql STABLE SECURITY DEFINER
SET statement_timeout = '10s'
SET search_path = ''
AS $$
  SELECT g.grant_year AS year, SUM(g.amount) AS total_amount
  FROM public.grants g
  JOIN public.dept_grants_mv d ON d.dept_slug = p_slug
  WHERE g.department = d.department
    AND g.superseded IS NOT TRUE
    AND g.is_credit IS NOT TRUE
    AND g.grant_year BETWEEN 2016 AND EXTRACT(YEAR FROM NOW())::INT
  GROUP BY g.grant_year
  ORDER BY g.grant_year;
$$;

GRANT EXECUTE ON FUNCTION public.get_dept_yearly_amounts TO anon, authenticated;
