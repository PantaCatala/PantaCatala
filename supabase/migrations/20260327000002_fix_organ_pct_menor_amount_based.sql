-- Migration: Fix pct_menor to be amount-based (EC Single Market Scoreboard standard)
-- Date: 2026-03-27
-- Reason: EC standard for "directly awarded contracts" indicator uses % of total VALUE,
--         not % of total count. Previous version used COUNT which inflated values 10-75x
--         (e.g. ICS: 91.4% count vs 5.5% amount; Barcelona: 82% count vs 1.1% amount).
-- Ref: https://single-market-scoreboard.ec.europa.eu/business-framework-conditions/public-procurement_en

-- Drop and recreate organ_concurrency_mv with corrected pct_menor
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
    -- Sol·licitador únic: % de procediments licitados amb 1 oferta (EC standard: by count of tendered)
    ROUND(100.0 * COUNT(*) FILTER (WHERE num_bidders = 1)
      / NULLIF(COUNT(*) FILTER (WHERE num_bidders IS NOT NULL), 0), 1) AS pct_sole_bidder,
    -- Competitiu: % de procediments oberts amb 2+ licitadors (EC standard: by count of tendered)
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
  -- EC Single Market Scoreboard semaphore (thresholds applied to value-based pct_menor)
  CASE
    WHEN COALESCE(ob.pct_menor, 0) > 20 OR COALESCE(ob.pct_sole_bidder, 0) > 20 THEN 'RED'
    WHEN COALESCE(ob.pct_menor, 0) > 10 OR COALESCE(ob.pct_sole_bidder, 0) > 10 THEN 'AMBER'
    ELSE 'GREEN'
  END AS ec_semaphore
FROM organ_base ob
LEFT JOIN organ_top5 ot ON ot.organ = ob.organ;

CREATE UNIQUE INDEX organ_concurrency_mv_organ_idx ON organ_concurrency_mv (organ);
