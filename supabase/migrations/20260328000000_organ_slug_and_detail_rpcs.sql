-- Migration: Add organ_slug to matviews + new fitxa atorgant RPCs
-- Date: 2026-03-28
-- Purpose: Enable /contractes/organ/[slug] route — individual fitxa for each contract-awarding organ.
-- Depends on: 20260327000002_fix_organ_pct_menor_amount_based.sql (defines organ_concurrency_mv)
--             20260327000001_organ_ranking_rpcs.sql (defines search_organ_ranking — dropped by CASCADE)

-- ============================================================
-- 1. slugify_organ() — mirrors scripts/lib/slugify.ts exactly
-- ⚠️  STABLE (not IMMUTABLE): unaccent() is STABLE in Postgres.
--     Using IMMUTABLE would be incorrect and cause bad query plan caching.
-- ============================================================
CREATE OR REPLACE FUNCTION slugify_organ(input TEXT)
RETURNS TEXT LANGUAGE sql STABLE STRICT
SET search_path = ''
AS $$
  SELECT regexp_replace(        -- level 1 (outermost): strip leading/trailing hyphens
    regexp_replace(             -- level 2: non-alphanumeric → hyphen
    regexp_replace(             -- level 3: SC suffix
    regexp_replace(             -- level 4: SL suffix
    regexp_replace(             -- level 5: SA suffix
    regexp_replace(             -- level 6: SCP suffix
    regexp_replace(             -- level 7: SCCL suffix
    regexp_replace(             -- level 8: SLU suffix
    regexp_replace(             -- level 9: SAU suffix
    regexp_replace(             -- level 10: ASSOC
    regexp_replace(             -- level 11: HOSP
    regexp_replace(             -- level 12: INST
    regexp_replace(             -- level 13: UNIV
    regexp_replace(             -- level 14: FUND
    regexp_replace(             -- level 15: CONS
    regexp_replace(             -- level 16: DIPUT
    regexp_replace(             -- level 17: AJ (must come after AJUNT)
    regexp_replace(             -- level 18 (innermost): AJUNT
      upper(public.unaccent(input)),
      E'\\mAJUNT\\M\\.?\\s*', 'AJUNTAMENT ', 'g'),
      E'\\mAJ\\M\\.?\\s*', 'AJUNTAMENT ', 'g'),
      E'\\mDIPUT\\M\\.?\\s*', 'DIPUTACIO ', 'g'),
      E'\\mCONS\\M\\.?\\s*', 'CONSORCI ', 'g'),
      E'\\mFUND\\M\\.?\\s*', 'FUNDACIO ', 'g'),
      E'\\mUNIV\\M\\.?\\s*', 'UNIVERSITAT ', 'g'),
      E'\\mINST\\M\\.?\\s*', 'INSTITUT ', 'g'),
      E'\\mHOSP\\M\\.?\\s*', 'HOSPITAL ', 'g'),
      E'\\mASSOC\\M\\.?\\s*', 'ASSOCIACIO ', 'g'),
      E'\\mS\\.?\\s*A\\.?\\s*U\\M\\.?', 'SAU', 'g'),
      E'\\mS\\.?\\s*L\\.?\\s*U\\M\\.?', 'SLU', 'g'),
      E'\\mS\\.?\\s*C\\.?\\s*C\\.?\\s*L\\M\\.?', 'SCCL', 'g'),
      E'\\mS\\.?\\s*C\\.?\\s*P\\M\\.?', 'SCP', 'g'),
      E'\\mS\\.?\\s*A\\M\\.?', 'SA', 'g'),
      E'\\mS\\.?\\s*L\\M\\.?', 'SL', 'g'),
      E'\\mS\\.?\\s*C\\M\\.?', 'SC', 'g'),
      '[^A-Z0-9]+', '-', 'g'),
    '^-|-$', '', 'g')
$$;

-- ============================================================
-- 2. Performance: covering index for get_organ_top_beneficiaris
--    Enables index-only scans on the correlated subquery for pct_top5
-- ============================================================
DROP INDEX IF EXISTS idx_contracts_organ;
CREATE INDEX IF NOT EXISTS idx_contracts_organ_active
  ON public.contracts (organ)
  INCLUDE (entity_id, amount, contract_year)
  WHERE superseded IS NOT TRUE AND organ IS NOT NULL AND amount > 0;

-- ============================================================
-- 3. Recreate organ_concurrency_mv with organ_slug column
--    CASCADE drops: search_organ_ranking RPC (recreated below)
-- ============================================================
DROP MATERIALIZED VIEW IF EXISTS organ_concurrency_mv CASCADE;

CREATE MATERIALIZED VIEW organ_concurrency_mv AS
WITH organ_base AS (
  SELECT
    organ,
    COUNT(*) AS total_contracts,
    ROUND(SUM(amount)::numeric, 2) AS total_amount,
    COUNT(DISTINCT entity_id) AS entity_count,
    -- Adj. directa: % del VALOR total adjudicat sense licitació (EC standard: by value)
    ROUND(100.0 *
      COALESCE(SUM(amount) FILTER (WHERE procedure_type IN ('Contracte menor', 'Adjudicacions directes no menors')), 0)
      / NULLIF(SUM(amount), 0), 1) AS pct_menor,
    -- Sol·licitador únic: % de procediments licitados amb 1 oferta
    ROUND(100.0 * COUNT(*) FILTER (WHERE num_bidders = 1)
      / NULLIF(COUNT(*) FILTER (WHERE num_bidders IS NOT NULL), 0), 1) AS pct_sole_bidder,
    -- Competitiu: % de procediments oberts amb 2+ licitadors
    ROUND(100.0 * COUNT(*) FILTER (WHERE procedure_type LIKE 'Obert%' AND num_bidders >= 2)
      / NULLIF(COUNT(*) FILTER (WHERE procedure_type IS NOT NULL), 0), 1) AS pct_competitive
  FROM contracts
  WHERE superseded IS NOT TRUE AND organ IS NOT NULL AND amount > 0
  GROUP BY organ
  HAVING SUM(amount) >= 100000 AND COUNT(*) >= 20
),
-- Top 5 beneficiary concentration per organ
organ_top5 AS (
  SELECT organ, ROUND(100.0 * top5_amount / NULLIF(total_amount, 0), 1) AS pct_top5
  FROM (
    SELECT ob.organ, ob.total_amount,
      (SELECT COALESCE(SUM(sub.entity_amount), 0) FROM (
        SELECT SUM(c2.amount) AS entity_amount
        FROM contracts c2
        WHERE c2.organ = ob.organ AND c2.superseded IS NOT TRUE AND c2.amount > 0
        GROUP BY c2.entity_id
        ORDER BY entity_amount DESC
        LIMIT 5
      ) sub) AS top5_amount
    FROM organ_base ob
  ) calc
)
SELECT ob.*,
  COALESCE(ot.pct_top5, 0) AS pct_top5,
  CASE
    WHEN COALESCE(ob.pct_menor, 0) > 20 OR COALESCE(ob.pct_sole_bidder, 0) > 20 THEN 'RED'
    WHEN COALESCE(ob.pct_menor, 0) > 10 OR COALESCE(ob.pct_sole_bidder, 0) > 10 THEN 'AMBER'
    ELSE 'GREEN'
  END AS ec_semaphore,
  slugify_organ(ob.organ) AS organ_slug   -- NEW
FROM organ_base ob
LEFT JOIN organ_top5 ot ON ot.organ = ob.organ;

CREATE UNIQUE INDEX organ_concurrency_mv_organ_idx ON organ_concurrency_mv (organ);
CREATE UNIQUE INDEX organ_concurrency_mv_slug_idx  ON organ_concurrency_mv (organ_slug);   -- NEW

-- ============================================================
-- 4. Recreate organ_sparkline_mv with organ_slug column
--    (also dropped by CASCADE above)
-- ============================================================
DROP MATERIALIZED VIEW IF EXISTS organ_sparkline_mv CASCADE;

CREATE MATERIALIZED VIEW organ_sparkline_mv AS
SELECT organ,
  slugify_organ(organ) AS organ_slug,   -- NEW
  jsonb_agg(
    jsonb_build_object('y', contract_year, 'v', pct_menor)
    ORDER BY contract_year
  ) AS yearly_data
FROM (
  SELECT organ, contract_year,
    ROUND(100.0 *
      COALESCE(SUM(amount) FILTER (WHERE procedure_type IN ('Contracte menor', 'Adjudicacions directes no menors')), 0)
      / NULLIF(SUM(amount), 0), 1) AS pct_menor
  FROM contracts
  WHERE superseded IS NOT TRUE AND organ IS NOT NULL AND amount > 0
    AND contract_year BETWEEN 2018 AND 2026
  GROUP BY organ, contract_year
) sub
GROUP BY organ;

CREATE UNIQUE INDEX organ_sparkline_mv_organ_idx ON organ_sparkline_mv (organ);
-- Note: organ_slug is NOT unique in sparkline_mv (covers all organs, including sub-threshold ones
-- that share a slug collision). We JOIN on organ (unique) in all RPCs, not on organ_slug.
CREATE INDEX organ_sparkline_mv_slug_idx ON organ_sparkline_mv (organ_slug);

-- ============================================================
-- 5. Recreate search_organ_ranking (dropped by CASCADE) — adds organ_slug
-- ============================================================
DROP FUNCTION IF EXISTS search_organ_ranking(TEXT, TEXT, TEXT, TEXT, INT, INT);

CREATE OR REPLACE FUNCTION search_organ_ranking(
  p_search TEXT DEFAULT NULL,
  p_semaphore TEXT DEFAULT NULL,
  p_sort TEXT DEFAULT 'total_amount',
  p_order TEXT DEFAULT 'desc',
  p_limit INT DEFAULT 50,
  p_offset INT DEFAULT 0
) RETURNS TABLE(
  organ TEXT,
  organ_slug TEXT,
  total_contracts BIGINT,
  total_amount NUMERIC,
  entity_count BIGINT,
  pct_menor NUMERIC,
  pct_sole_bidder NUMERIC,
  pct_competitive NUMERIC,
  pct_top5 NUMERIC,
  ec_semaphore TEXT,
  yearly_data JSONB,
  total_count BIGINT
) LANGUAGE sql STABLE SECURITY DEFINER
SET statement_timeout = '10s'
SET search_path = ''
AS $$
  WITH filtered AS (
    SELECT o.*, s.yearly_data
    FROM public.organ_concurrency_mv o
    LEFT JOIN public.organ_sparkline_mv s ON s.organ = o.organ
    WHERE (p_search IS NULL OR o.organ ILIKE '%' || p_search || '%')
      AND (p_semaphore IS NULL OR o.ec_semaphore = p_semaphore)
  )
  SELECT
    f.organ, f.organ_slug, f.total_contracts, f.total_amount, f.entity_count,
    f.pct_menor, f.pct_sole_bidder, f.pct_competitive, f.pct_top5,
    f.ec_semaphore, f.yearly_data,
    COUNT(*) OVER () AS total_count
  FROM filtered f
  ORDER BY
    CASE WHEN p_sort = 'total_amount' AND p_order = 'desc' THEN f.total_amount END DESC NULLS LAST,
    CASE WHEN p_sort = 'total_amount' AND p_order = 'asc' THEN f.total_amount END ASC NULLS LAST,
    CASE WHEN p_sort = 'pct_menor' AND p_order = 'desc' THEN f.pct_menor END DESC NULLS LAST,
    CASE WHEN p_sort = 'pct_menor' AND p_order = 'asc' THEN f.pct_menor END ASC NULLS LAST,
    CASE WHEN p_sort = 'pct_sole_bidder' AND p_order = 'desc' THEN f.pct_sole_bidder END DESC NULLS LAST,
    CASE WHEN p_sort = 'pct_sole_bidder' AND p_order = 'asc' THEN f.pct_sole_bidder END ASC NULLS LAST,
    CASE WHEN p_sort = 'pct_competitive' AND p_order = 'desc' THEN f.pct_competitive END DESC NULLS LAST,
    CASE WHEN p_sort = 'pct_competitive' AND p_order = 'asc' THEN f.pct_competitive END ASC NULLS LAST,
    CASE WHEN p_sort = 'total_contracts' AND p_order = 'desc' THEN f.total_contracts END DESC NULLS LAST,
    CASE WHEN p_sort = 'total_contracts' AND p_order = 'asc' THEN f.total_contracts END ASC NULLS LAST,
    CASE WHEN p_sort = 'pct_top5' AND p_order = 'desc' THEN f.pct_top5 END DESC NULLS LAST,
    CASE WHEN p_sort = 'pct_top5' AND p_order = 'asc' THEN f.pct_top5 END ASC NULLS LAST,
    f.total_amount DESC
  LIMIT p_limit OFFSET p_offset;
$$;

-- Global stats (recreate; was also dropped by CASCADE)
CREATE OR REPLACE FUNCTION get_organ_global_stats()
RETURNS TABLE(
  total_organs BIGINT,
  total_red BIGINT,
  total_amber BIGINT,
  total_green BIGINT,
  avg_pct_menor NUMERIC,
  total_contract_amount NUMERIC
) LANGUAGE sql STABLE SECURITY DEFINER
SET statement_timeout = '5s'
SET search_path = ''
AS $$
  SELECT
    COUNT(*),
    COUNT(*) FILTER (WHERE ec_semaphore = 'RED'),
    COUNT(*) FILTER (WHERE ec_semaphore = 'AMBER'),
    COUNT(*) FILTER (WHERE ec_semaphore = 'GREEN'),
    ROUND(AVG(pct_menor)::numeric, 1),
    ROUND(SUM(total_amount)::numeric, 0)
  FROM public.organ_concurrency_mv;
$$;

-- ============================================================
-- 6. NEW: get_organ_detail(p_slug TEXT)
-- ============================================================
DROP FUNCTION IF EXISTS get_organ_detail(TEXT);

CREATE OR REPLACE FUNCTION get_organ_detail(p_slug TEXT)
RETURNS TABLE (
  organ TEXT,
  organ_slug TEXT,
  total_contracts BIGINT,
  total_amount NUMERIC,
  entity_count BIGINT,
  pct_menor NUMERIC,
  pct_sole_bidder NUMERIC,
  pct_competitive NUMERIC,
  pct_top5 NUMERIC,
  ec_semaphore TEXT,
  ec_score NUMERIC,
  yearly_data JSONB
)
LANGUAGE sql STABLE SECURITY DEFINER
SET statement_timeout = '10s'
SET search_path = ''
AS $$
  SELECT
    o.organ, o.organ_slug, o.total_contracts, o.total_amount, o.entity_count,
    o.pct_menor, o.pct_sole_bidder, o.pct_competitive, o.pct_top5,
    o.ec_semaphore,
    ROUND(
      (COALESCE(o.pct_menor, 0) + COALESCE(o.pct_sole_bidder, 0)
       + COALESCE(o.pct_top5, 0) + (100 - COALESCE(o.pct_competitive, 100))) / 4.0, 1
    ) AS ec_score,
    s.yearly_data
  FROM public.organ_concurrency_mv o
  LEFT JOIN public.organ_sparkline_mv s ON s.organ_slug = o.organ_slug
  WHERE o.organ_slug = p_slug
  LIMIT 1;
$$;

-- ============================================================
-- 7. NEW: get_organ_top_beneficiaris(p_slug TEXT, p_limit INT)
-- Security: LEAST(p_limit, 100) caps parameter to prevent DoS amplification
-- Security: Filter is_anonymized — GDPR-protected individuals
-- ============================================================
DROP FUNCTION IF EXISTS get_organ_top_beneficiaris(TEXT, INT);

CREATE OR REPLACE FUNCTION get_organ_top_beneficiaris(p_slug TEXT, p_limit INT DEFAULT 25)
RETURNS TABLE (
  entity_id UUID,
  entity_slug TEXT,
  entity_name TEXT,
  total_amount NUMERIC,
  total_contracts BIGINT,
  pct_of_organ NUMERIC
)
LANGUAGE sql STABLE SECURITY DEFINER
SET statement_timeout = '15s'
SET search_path = ''
AS $$
  WITH organ_row AS (
    SELECT organ, total_amount AS organ_total
    FROM public.organ_concurrency_mv
    WHERE organ_slug = p_slug
    LIMIT 1
  ),
  beneficiaris AS (
    SELECT
      c.entity_id,
      e.slug AS entity_slug,
      e.name AS entity_name,
      ROUND(SUM(c.amount)::numeric, 2) AS total_amount,
      COUNT(*)::BIGINT AS total_contracts
    FROM public.contracts c
    JOIN organ_row r ON c.organ = r.organ
    LEFT JOIN public.entities e ON e.id = c.entity_id
    WHERE c.superseded IS NOT TRUE
      AND c.amount > 0
      AND (e.is_anonymized IS NOT TRUE OR e.id IS NULL)
    GROUP BY c.entity_id, e.slug, e.name
    ORDER BY total_amount DESC
    LIMIT LEAST(p_limit, 100)
  )
  SELECT
    b.entity_id, b.entity_slug, b.entity_name,
    b.total_amount, b.total_contracts,
    ROUND(100.0 * b.total_amount / NULLIF(r.organ_total, 0), 1) AS pct_of_organ
  FROM beneficiaris b, organ_row r;
$$;

-- ============================================================
-- 8. NEW: get_organ_yearly_amounts(p_slug TEXT)
-- ============================================================
DROP FUNCTION IF EXISTS get_organ_yearly_amounts(TEXT);

CREATE OR REPLACE FUNCTION get_organ_yearly_amounts(p_slug TEXT)
RETURNS TABLE (year INT, total_amount NUMERIC, pct_menor NUMERIC)
LANGUAGE sql STABLE SECURITY DEFINER
SET statement_timeout = '10s'
SET search_path = ''
AS $$
  WITH organ_row AS (
    SELECT organ FROM public.organ_concurrency_mv WHERE organ_slug = p_slug LIMIT 1
  )
  SELECT
    c.contract_year AS year,
    ROUND(SUM(c.amount)::numeric, 2) AS total_amount,
    ROUND(100.0 * COALESCE(SUM(c.amount) FILTER (
      WHERE c.procedure_type IN ('Contracte menor', 'Adjudicacions directes no menors')
    ), 0) / NULLIF(SUM(c.amount), 0), 1) AS pct_menor
  FROM public.contracts c, organ_row r
  WHERE c.organ = r.organ
    AND c.superseded IS NOT TRUE
    AND c.amount > 0
    AND c.contract_year BETWEEN 2015 AND 2026
  GROUP BY c.contract_year
  ORDER BY c.contract_year;
$$;

-- ============================================================
-- 9. UPDATE: get_contract_organ_breakdown — add organ_slug
--    Backward-compatible: organ_slug is nullable (organs below threshold return NULL)
-- ============================================================
DROP FUNCTION IF EXISTS get_contract_organ_breakdown(TEXT, TEXT);

CREATE OR REPLACE FUNCTION get_contract_organ_breakdown(
  p_cif TEXT DEFAULT NULL,
  p_slug TEXT DEFAULT NULL
)
RETURNS TABLE(organ TEXT, organ_slug TEXT, total_amount NUMERIC, contract_count BIGINT, pct NUMERIC)
LANGUAGE sql STABLE
SET statement_timeout = '10s'
SET search_path = ''
AS $$
  WITH entity_contracts AS (
    SELECT c.organ, c.amount
    FROM public.contracts c
    WHERE ((p_cif IS NOT NULL AND c.cif = p_cif)
       OR (p_cif IS NULL AND c.entity_slug = p_slug))
    AND (c.superseded IS NOT TRUE)
  ),
  totals AS (
    SELECT SUM(amount) AS grand_total FROM entity_contracts
  ),
  grouped AS (
    SELECT
      COALESCE(ec.organ, 'Desconegut') AS organ,
      SUM(ec.amount) AS total_amount,
      COUNT(*) AS contract_count
    FROM entity_contracts ec
    GROUP BY COALESCE(ec.organ, 'Desconegut')
  )
  SELECT
    g.organ,
    ocm.organ_slug,
    g.total_amount,
    g.contract_count,
    CASE WHEN t.grand_total > 0
      THEN ROUND((g.total_amount / t.grand_total) * 100, 1)
      ELSE 0
    END AS pct
  FROM grouped g
  CROSS JOIN totals t
  LEFT JOIN public.organ_concurrency_mv ocm ON ocm.organ = g.organ
  ORDER BY g.total_amount DESC
  LIMIT 20;
$$;
