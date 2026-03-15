-- Contract organ breakdown for entity page
CREATE OR REPLACE FUNCTION get_contract_organ_breakdown(
  p_cif TEXT DEFAULT NULL,
  p_slug TEXT DEFAULT NULL
)
RETURNS TABLE(organ TEXT, total_amount NUMERIC, contract_count BIGINT, pct NUMERIC)
LANGUAGE sql STABLE
AS $$
  WITH entity_contracts AS (
    SELECT c.organ, c.amount
    FROM contracts c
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
    g.total_amount,
    g.contract_count,
    CASE WHEN t.grand_total > 0
      THEN ROUND((g.total_amount / t.grand_total) * 100, 1)
      ELSE 0
    END AS pct
  FROM grouped g, totals t
  ORDER BY g.total_amount DESC
  LIMIT 20;
$$;

-- Entity ranking by total public funds
CREATE OR REPLACE FUNCTION get_entity_rank(p_total_public_funds NUMERIC)
RETURNS TABLE(rank BIGINT, total_entities BIGINT, percentile NUMERIC)
LANGUAGE sql STABLE
AS $$
  SELECT
    (SELECT COUNT(*) + 1 FROM entities
     WHERE COALESCE(total_public_funds, total_amount) > p_total_public_funds
       AND total_grants > 0) AS rank,
    (SELECT COUNT(*) FROM entities WHERE total_grants > 0) AS total_entities,
    ROUND(
      (1.0 - (SELECT COUNT(*)::numeric FROM entities
               WHERE COALESCE(total_public_funds, total_amount) > p_total_public_funds
                 AND total_grants > 0)
       / NULLIF((SELECT COUNT(*)::numeric FROM entities WHERE total_grants > 0), 0)
      ) * 100, 2
    ) AS percentile;
$$;
