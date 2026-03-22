-- Person classification: separate physical persons from juridical entities
-- Also rebuild homepage matview to exclude persons, add person stats matview

-- 1a. Add is_person and is_anonymized columns
ALTER TABLE entities ADD COLUMN IF NOT EXISTS is_person BOOLEAN DEFAULT FALSE;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS is_anonymized BOOLEAN DEFAULT FALSE;

-- 1b. Mark PFA as persons (ONLY if CIF looks like a personal NIF, not a company)
-- Company CIFs start with A-W; personal NIFs start with 0-9, X, Y, Z
UPDATE entities SET is_person = true
WHERE beneficiary_type = 'PFA'
  AND (cif IS NULL OR LEFT(cif, 1) SIMILAR TO '[0-9XYZK]');

-- 1c. Backfill beneficiary_type from grants for NULL-type entities with RAISC data
UPDATE entities e SET beneficiary_type = sub.bt
FROM (
  SELECT DISTINCT ON (g.entity_slug) g.entity_slug, g.beneficiary_type_code as bt
  FROM grants g WHERE g.beneficiary_type_code IS NOT NULL AND g.superseded IS NOT TRUE
  ORDER BY g.entity_slug, g.created_at DESC
) sub
WHERE e.slug = sub.entity_slug AND e.beneficiary_type IS NULL;

-- 1d. Mark any newly-discovered PFA (same CIF guard)
UPDATE entities SET is_person = true
WHERE beneficiary_type = 'PFA' AND is_person = false
  AND (cif IS NULL OR LEFT(cif, 1) SIMILAR TO '[0-9XYZK]');

-- 1e. Index
CREATE INDEX IF NOT EXISTS idx_entities_is_person ON entities (is_person) WHERE is_person = true;

-- 1f. Rebuild homepage matview (exclude persons)
DROP MATERIALIZED VIEW IF EXISTS homepage_stats_mv;
CREATE MATERIALIZED VIEW homepage_stats_mv AS
SELECT
  COALESCE(SUM(total_amount), 0) AS total_amount,
  COUNT(*) AS entity_count,
  COALESCE(SUM(total_grants), 0) AS grant_count
FROM entities
WHERE total_grants > 0 AND is_anonymized = false AND is_person = false;
CREATE UNIQUE INDEX ON homepage_stats_mv (total_amount);

-- 1g. Person stats matview
CREATE MATERIALIZED VIEW IF NOT EXISTS person_stats_mv AS
SELECT
  COALESCE(SUM(total_amount), 0) AS total_amount,
  COUNT(*) AS person_count,
  COALESCE(SUM(total_grants), 0) AS grant_count
FROM entities
WHERE total_grants > 0 AND is_anonymized = false AND is_person = true;
CREATE UNIQUE INDEX ON person_stats_mv (total_amount);

-- 1h. Update RPC to include person stats (drop first to change return type)
DROP FUNCTION IF EXISTS get_homepage_stats();
CREATE OR REPLACE FUNCTION get_homepage_stats()
RETURNS TABLE(total_amount NUMERIC, entity_count BIGINT, grant_count BIGINT, person_count BIGINT, person_amount NUMERIC) AS $$
  SELECT
    h.total_amount, h.entity_count, h.grant_count,
    p.person_count, p.total_amount as person_amount
  FROM homepage_stats_mv h, person_stats_mv p;
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- 1i. Update yearly category RPC (drop first to change return type)
DROP FUNCTION IF EXISTS get_yearly_by_category();
CREATE OR REPLACE FUNCTION get_yearly_by_category()
RETURNS TABLE(year INT, total NUMERIC, fundacions NUMERIC, tercer_sector NUMERIC, observatoris NUMERIC, empreses NUMERIC, premsa NUMERIC, persones NUMERIC) AS $$
  SELECT
    ys.year::INT,
    SUM(ys.total_amount) as total,
    SUM(CASE WHEN e.name ILIKE '%fundaci%' THEN ys.total_amount ELSE 0 END),
    SUM(CASE WHEN e.is_tercer_sector = true THEN ys.total_amount ELSE 0 END),
    SUM(CASE WHEN e.is_observatory = true THEN ys.total_amount ELSE 0 END),
    SUM(CASE WHEN e.beneficiary_type IN ('PFA', 'GRA') THEN ys.total_amount ELSE 0 END),
    SUM(CASE WHEN e.is_premsa = true THEN ys.total_amount ELSE 0 END),
    SUM(CASE WHEN e.is_person = true THEN ys.total_amount ELSE 0 END)
  FROM entity_yearly_stats ys
  JOIN entities e ON e.id = ys.entity_id
  WHERE e.total_grants > 0
  GROUP BY ys.year
  ORDER BY ys.year;
$$ LANGUAGE sql SECURITY DEFINER STABLE;
