-- Keyword filter RPCs for /subvencions and /contractes pages
-- Enables filtering by finalitat, department, organ, procedure_type

-- ============================================================
-- GRANTS: Filter option dropdowns
-- ============================================================

-- List of RAISC finalitats with counts
CREATE OR REPLACE FUNCTION get_finalitat_options()
RETURNS TABLE(finalitat TEXT, grant_count BIGINT, total_amount NUMERIC) AS $$
  SELECT finalitat_rais, COUNT(*), SUM(amount)
  FROM grants WHERE superseded IS NOT TRUE AND finalitat_rais IS NOT NULL
  GROUP BY finalitat_rais ORDER BY SUM(amount) DESC;
$$ LANGUAGE sql STABLE;

-- List of departments with counts
CREATE OR REPLACE FUNCTION get_department_options()
RETURNS TABLE(department TEXT, grant_count BIGINT, total_amount NUMERIC) AS $$
  SELECT department, COUNT(*), SUM(amount)
  FROM grants WHERE superseded IS NOT TRUE AND department IS NOT NULL
  GROUP BY department ORDER BY SUM(amount) DESC;
$$ LANGUAGE sql STABLE;

-- ============================================================
-- GRANTS: Filtered entity search (table)
-- ============================================================

CREATE OR REPLACE FUNCTION search_grants_entities(
  p_finalitat TEXT DEFAULT NULL,
  p_department TEXT DEFAULT NULL,
  p_sort TEXT DEFAULT 'total_amount',
  p_ascending BOOLEAN DEFAULT FALSE,
  p_limit INT DEFAULT 50,
  p_offset INT DEFAULT 0
) RETURNS TABLE(
  entity_id UUID, slug TEXT, name TEXT, cif TEXT,
  matched_amount NUMERIC, matched_grants BIGINT,
  menjometre_score NUMERIC, municipality TEXT,
  beneficiary_type TEXT, accountability_ratio NUMERIC,
  total_count BIGINT
) AS $$
WITH filtered AS (
  SELECT g.entity_id, SUM(g.amount) AS total_amount, COUNT(*) AS total_grants
  FROM grants g
  WHERE g.superseded IS NOT TRUE AND g.entity_id IS NOT NULL
    AND (p_finalitat IS NULL OR g.finalitat_rais = p_finalitat)
    AND (p_department IS NULL OR g.department = p_department)
  GROUP BY g.entity_id
  HAVING SUM(g.amount) > 0
),
with_entities AS (
  SELECT f.entity_id, e.slug, e.name, e.cif,
         f.total_amount AS matched_amount, f.total_grants AS matched_grants,
         e.menjometre_score, e.municipality, e.beneficiary_type,
         e.accountability_ratio,
         COUNT(*) OVER() AS total_count
  FROM filtered f
  JOIN entities e ON e.id = f.entity_id
  WHERE e.is_anonymized = FALSE
)
SELECT * FROM with_entities
ORDER BY
  CASE WHEN p_sort='total_amount' AND NOT p_ascending THEN matched_amount END DESC NULLS LAST,
  CASE WHEN p_sort='total_amount' AND p_ascending THEN matched_amount END ASC NULLS LAST,
  CASE WHEN p_sort='total_grants' AND NOT p_ascending THEN matched_grants END DESC NULLS LAST,
  CASE WHEN p_sort='total_grants' AND p_ascending THEN matched_grants END ASC NULLS LAST,
  CASE WHEN p_sort='name' AND p_ascending THEN name END ASC NULLS LAST,
  CASE WHEN p_sort='name' AND NOT p_ascending THEN name END DESC NULLS LAST
LIMIT p_limit OFFSET p_offset;
$$ LANGUAGE sql STABLE;

-- ============================================================
-- GRANTS: Filtered yearly totals (chart)
-- ============================================================

CREATE OR REPLACE FUNCTION search_grants_yearly(
  p_finalitat TEXT DEFAULT NULL,
  p_department TEXT DEFAULT NULL
) RETURNS TABLE(year INT, total_amount NUMERIC) AS $$
  SELECT g.grant_year, SUM(g.amount)
  FROM grants g
  WHERE g.superseded IS NOT TRUE AND g.grant_year IS NOT NULL
    AND (p_finalitat IS NULL OR g.finalitat_rais = p_finalitat)
    AND (p_department IS NULL OR g.department = p_department)
  GROUP BY g.grant_year ORDER BY g.grant_year;
$$ LANGUAGE sql STABLE;

-- ============================================================
-- CONTRACTS: Filter option dropdowns
-- ============================================================

-- List of contracting organs
CREATE OR REPLACE FUNCTION get_contract_organ_options()
RETURNS TABLE(organ TEXT, contract_count BIGINT, total_amount NUMERIC) AS $$
  SELECT organ, COUNT(*), SUM(amount)
  FROM contracts WHERE superseded IS NOT TRUE AND organ IS NOT NULL
  GROUP BY organ ORDER BY SUM(amount) DESC;
$$ LANGUAGE sql STABLE;

-- List of contract procedures
CREATE OR REPLACE FUNCTION get_contract_procedure_options()
RETURNS TABLE(procedure_type TEXT, contract_count BIGINT, total_amount NUMERIC) AS $$
  SELECT procedure_type, COUNT(*), SUM(amount)
  FROM contracts WHERE superseded IS NOT TRUE AND procedure_type IS NOT NULL
  GROUP BY procedure_type ORDER BY SUM(amount) DESC;
$$ LANGUAGE sql STABLE;

-- ============================================================
-- CONTRACTS: Filtered entity search (table)
-- ============================================================

CREATE OR REPLACE FUNCTION search_contracts_entities(
  p_organ TEXT DEFAULT NULL,
  p_procedure TEXT DEFAULT NULL,
  p_sort TEXT DEFAULT 'total_amount',
  p_ascending BOOLEAN DEFAULT FALSE,
  p_limit INT DEFAULT 50,
  p_offset INT DEFAULT 0
) RETURNS TABLE(
  entity_id UUID, slug TEXT, name TEXT, cif TEXT,
  matched_amount NUMERIC, matched_contracts BIGINT,
  municipality TEXT, primary_contract_type TEXT,
  total_count BIGINT
) AS $$
WITH filtered AS (
  SELECT c.entity_id, SUM(c.amount) AS total_amount, COUNT(*) AS total_contracts
  FROM contracts c
  WHERE c.superseded IS NOT TRUE AND c.entity_id IS NOT NULL
    AND (p_organ IS NULL OR c.organ = p_organ)
    AND (p_procedure IS NULL OR c.procedure_type = p_procedure)
  GROUP BY c.entity_id
  HAVING SUM(c.amount) > 0
),
with_entities AS (
  SELECT f.entity_id, e.slug, e.name, e.cif,
         f.total_amount AS matched_amount, f.total_contracts AS matched_contracts,
         e.municipality, e.primary_contract_type,
         COUNT(*) OVER() AS total_count
  FROM filtered f
  JOIN entities e ON e.id = f.entity_id
  WHERE e.is_anonymized = FALSE
)
SELECT * FROM with_entities
ORDER BY
  CASE WHEN p_sort='total_amount' AND NOT p_ascending THEN matched_amount END DESC NULLS LAST,
  CASE WHEN p_sort='total_amount' AND p_ascending THEN matched_amount END ASC NULLS LAST,
  CASE WHEN p_sort='total_contracts' AND NOT p_ascending THEN matched_contracts END DESC NULLS LAST,
  CASE WHEN p_sort='total_contracts' AND p_ascending THEN matched_contracts END ASC NULLS LAST,
  CASE WHEN p_sort='name' AND p_ascending THEN name END ASC NULLS LAST,
  CASE WHEN p_sort='name' AND NOT p_ascending THEN name END DESC NULLS LAST
LIMIT p_limit OFFSET p_offset;
$$ LANGUAGE sql STABLE;

-- ============================================================
-- CONTRACTS: Filtered yearly totals (chart)
-- ============================================================

CREATE OR REPLACE FUNCTION search_contracts_yearly(
  p_organ TEXT DEFAULT NULL,
  p_procedure TEXT DEFAULT NULL
) RETURNS TABLE(year INT, total_amount NUMERIC) AS $$
  SELECT c.contract_year, SUM(c.amount)
  FROM contracts c
  WHERE c.superseded IS NOT TRUE AND c.contract_year IS NOT NULL
    AND (p_organ IS NULL OR c.organ = p_organ)
    AND (p_procedure IS NULL OR c.procedure_type = p_procedure)
  GROUP BY c.contract_year ORDER BY c.contract_year;
$$ LANGUAGE sql STABLE;

-- ============================================================
-- INDEXES for contract filters (grants already have indexes)
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_contracts_organ ON contracts (organ) WHERE organ IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_contracts_procedure ON contracts (procedure_type) WHERE procedure_type IS NOT NULL;
