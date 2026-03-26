-- Migration: Organ-level concurrency metrics for "Qui atorga" tabs
-- Date: 2026-03-27
-- Purpose: Materialized views for contracting organ ranking with EC Scoreboard benchmarking

-- ============================================================
-- 1. Organ concurrency metrics (main ranking view)
-- ============================================================
CREATE MATERIALIZED VIEW IF NOT EXISTS organ_concurrency_mv AS
WITH organ_base AS (
  SELECT
    organ,
    COUNT(*) AS total_contracts,
    ROUND(SUM(amount)::numeric, 2) AS total_amount,
    COUNT(DISTINCT entity_id) AS entity_count,
    -- Concurrency metrics
    ROUND(100.0 * COUNT(*) FILTER (WHERE procedure_type = 'Contracte menor')
      / NULLIF(COUNT(*), 0), 1) AS pct_menor,
    ROUND(100.0 * COUNT(*) FILTER (WHERE num_bidders = 1)
      / NULLIF(COUNT(*) FILTER (WHERE num_bidders IS NOT NULL), 0), 1) AS pct_sole_bidder,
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
  -- EC Single Market Scoreboard semaphore
  CASE
    WHEN COALESCE(ob.pct_menor, 0) > 20 OR COALESCE(ob.pct_sole_bidder, 0) > 20 THEN 'RED'
    WHEN COALESCE(ob.pct_menor, 0) > 10 OR COALESCE(ob.pct_sole_bidder, 0) > 10 THEN 'AMBER'
    ELSE 'GREEN'
  END AS ec_semaphore
FROM organ_base ob
LEFT JOIN organ_top5 ot ON ot.organ = ob.organ;

CREATE UNIQUE INDEX IF NOT EXISTS organ_concurrency_mv_organ_idx ON organ_concurrency_mv (organ);

-- ============================================================
-- 2. Organ sparkline data (yearly % menor as JSONB)
-- ============================================================
CREATE MATERIALIZED VIEW IF NOT EXISTS organ_sparkline_mv AS
SELECT organ,
  jsonb_agg(
    jsonb_build_object('y', contract_year, 'v', pct_menor)
    ORDER BY contract_year
  ) AS yearly_data
FROM (
  SELECT organ, contract_year,
    ROUND(100.0 * COUNT(*) FILTER (WHERE procedure_type = 'Contracte menor')
      / NULLIF(COUNT(*), 0), 1) AS pct_menor
  FROM contracts
  WHERE superseded IS NOT TRUE AND organ IS NOT NULL AND amount > 0
    AND contract_year BETWEEN 2018 AND 2026
  GROUP BY organ, contract_year
) sub
GROUP BY organ;

CREATE UNIQUE INDEX IF NOT EXISTS organ_sparkline_mv_organ_idx ON organ_sparkline_mv (organ);

-- ============================================================
-- 3. Grant department metrics (for /subvencions tab, lighter)
-- ============================================================
CREATE MATERIALIZED VIEW IF NOT EXISTS department_grants_mv AS
SELECT
  department,
  COUNT(*) AS total_grants,
  ROUND(SUM(amount)::numeric, 2) AS total_amount,
  COUNT(DISTINCT entity_id) AS entity_count,
  ROUND(SUM(amount) / NULLIF(COUNT(DISTINCT entity_id), 0), 0) AS avg_per_entity
FROM grants
WHERE superseded IS NOT TRUE AND is_credit IS NOT TRUE
  AND department IS NOT NULL AND department != ''
GROUP BY department
HAVING SUM(amount) >= 100000;

CREATE UNIQUE INDEX IF NOT EXISTS department_grants_mv_dept_idx ON department_grants_mv (department);
