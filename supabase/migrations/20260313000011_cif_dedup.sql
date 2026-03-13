-- ============================================================
-- CIF-Based Entity Deduplication Migration
--
-- Merges entities with the same CIF into one canonical entity
-- (the one with most grants). Flags anonymized "BENEF NO PUBLICABLE"
-- pseudo-entities. Creates slug_redirects table for URL compatibility.
-- ============================================================

BEGIN;

-- Step 1: Add new columns
ALTER TABLE entities ADD COLUMN IF NOT EXISTS is_anonymized BOOLEAN DEFAULT FALSE;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS slug_aliases TEXT[] DEFAULT '{}';

-- Step 2: Flag anonymized entities
UPDATE entities SET is_anonymized = TRUE WHERE slug LIKE 'BENEF-NO-PUBLICABLE%';

-- Step 3: Build merge mapping (temp tables)
-- For each CIF with multiple entities, pick canonical (highest total_grants)
CREATE TEMP TABLE cif_canonical AS
SELECT DISTINCT ON (cif) id AS canonical_id, cif, slug AS canonical_slug
FROM entities
WHERE cif IS NOT NULL AND cif != '' AND is_anonymized = FALSE
ORDER BY cif, total_grants DESC NULLS LAST, total_amount DESC NULLS LAST;

CREATE TEMP TABLE cif_merge AS
SELECT e.id AS old_id, e.slug AS old_slug, e.cif, c.canonical_id, c.canonical_slug
FROM entities e
JOIN cif_canonical c USING (cif)
WHERE e.id != c.canonical_id AND e.is_anonymized = FALSE;

-- Report merge stats
DO $$
DECLARE
  v_merge_count BIGINT;
  v_cif_count BIGINT;
BEGIN
  SELECT COUNT(*) INTO v_merge_count FROM cif_merge;
  SELECT COUNT(DISTINCT cif) INTO v_cif_count FROM cif_merge;
  RAISE NOTICE 'CIF dedup: merging % entities across % CIFs', v_merge_count, v_cif_count;
END $$;

-- Step 4: Collect slug aliases on canonical entities
UPDATE entities canon
SET slug_aliases = sub.aliases
FROM (
  SELECT canonical_id, array_agg(DISTINCT old_slug) AS aliases
  FROM cif_merge
  GROUP BY canonical_id
) sub
WHERE canon.id = sub.canonical_id;

-- Step 5: Merge enrichment data into canonical (fill NULLs from donors)
UPDATE entities canon SET
  municipality = COALESCE(canon.municipality, donor.municipality),
  comarca = COALESCE(canon.comarca, donor.comarca),
  comarca_code = COALESCE(canon.comarca_code, donor.comarca_code),
  province_code = COALESCE(canon.province_code, donor.province_code),
  beneficiary_type = COALESCE(canon.beneficiary_type, donor.beneficiary_type),
  category_level_0 = COALESCE(canon.category_level_0, donor.category_level_0),
  in_official_registry = COALESCE(canon.in_official_registry, donor.in_official_registry),
  files_accounts = COALESCE(canon.files_accounts, donor.files_accounts)
FROM (
  SELECT DISTINCT ON (canonical_id)
    canonical_id,
    e.municipality, e.comarca, e.comarca_code, e.province_code,
    e.beneficiary_type, e.category_level_0, e.in_official_registry, e.files_accounts
  FROM cif_merge m
  JOIN entities e ON e.id = m.old_id
  WHERE e.municipality IS NOT NULL OR e.comarca IS NOT NULL
    OR e.in_official_registry IS NOT NULL OR e.files_accounts IS NOT NULL
  ORDER BY canonical_id, e.total_grants DESC NULLS LAST
) donor
WHERE canon.id = donor.canonical_id;

-- Step 6: Reassign grants from non-canonical to canonical entities
UPDATE grants g
SET entity_id = m.canonical_id, entity_slug = m.canonical_slug
FROM cif_merge m
WHERE g.entity_id = m.old_id;

-- Step 7: Delete yearly stats for non-canonical (will be recalculated)
DELETE FROM entity_yearly_stats WHERE entity_id IN (SELECT old_id FROM cif_merge);

-- Step 8: Reassign entity_connections
UPDATE entity_connections SET entity_id = m.canonical_id
FROM cif_merge m WHERE entity_connections.entity_id = m.old_id;

UPDATE entity_connections SET related_entity_id = m.canonical_id
FROM cif_merge m WHERE entity_connections.related_entity_id = m.old_id;

-- Remove duplicate connections created by the merge
DELETE FROM entity_connections a
USING entity_connections b
WHERE a.id > b.id
  AND a.entity_id = b.entity_id
  AND a.related_entity_id = b.related_entity_id
  AND a.connection_type = b.connection_type
  AND a.detail = b.detail;

-- Step 9: Delete non-canonical entities
DELETE FROM entities WHERE id IN (SELECT old_id FROM cif_merge);

-- Step 10: Create slug redirect table
CREATE TABLE IF NOT EXISTS slug_redirects (
  old_slug TEXT PRIMARY KEY,
  cif TEXT NOT NULL
);

-- Insert alias slugs pointing to CIF
INSERT INTO slug_redirects (old_slug, cif)
SELECT unnest(slug_aliases), cif FROM entities
WHERE cif IS NOT NULL AND array_length(slug_aliases, 1) > 0
ON CONFLICT (old_slug) DO NOTHING;

-- Also insert current canonical slugs
INSERT INTO slug_redirects (old_slug, cif)
SELECT slug, cif FROM entities WHERE cif IS NOT NULL
ON CONFLICT (old_slug) DO NOTHING;

-- Step 11: Re-aggregate entity totals
WITH agg AS (
  SELECT entity_slug, SUM(amount) AS total_amount, COUNT(*) AS total_grants,
    MIN(grant_year) FILTER (WHERE grant_year IS NOT NULL) AS first_grant_year,
    MAX(grant_year) FILTER (WHERE grant_year IS NOT NULL) AS last_grant_year
  FROM grants WHERE superseded IS NOT TRUE GROUP BY entity_slug
)
UPDATE entities e SET
  total_amount = COALESCE(agg.total_amount, 0),
  total_grants = COALESCE(agg.total_grants, 0),
  first_grant_year = agg.first_grant_year,
  last_grant_year = agg.last_grant_year,
  updated_at = NOW()
FROM agg WHERE e.slug = agg.entity_slug;

-- Zero out entities with no non-superseded grants
UPDATE entities SET total_amount = 0, total_grants = 0, first_grant_year = NULL, last_grant_year = NULL
WHERE slug NOT IN (
  SELECT DISTINCT entity_slug FROM grants WHERE superseded IS NOT TRUE AND entity_slug IS NOT NULL
) AND total_grants > 0;

-- Step 12: Update homepage + person matviews to exclude anonymized
DROP MATERIALIZED VIEW IF EXISTS homepage_stats_mv;
CREATE MATERIALIZED VIEW homepage_stats_mv AS
SELECT
  COALESCE(SUM(total_amount), 0)::NUMERIC AS total_amount,
  COUNT(*)::BIGINT AS entity_count,
  COALESCE(SUM(total_grants), 0)::BIGINT AS grant_count
FROM entities
WHERE total_grants > 0 AND is_anonymized = FALSE AND is_person = FALSE;

CREATE UNIQUE INDEX ON homepage_stats_mv (total_amount);

DROP MATERIALIZED VIEW IF EXISTS person_stats_mv;
CREATE MATERIALIZED VIEW person_stats_mv AS
SELECT
  COALESCE(SUM(total_amount), 0)::NUMERIC AS total_amount,
  COUNT(*)::BIGINT AS person_count,
  COALESCE(SUM(total_grants), 0)::BIGINT AS grant_count
FROM entities
WHERE total_grants > 0 AND is_anonymized = FALSE AND is_person = TRUE;

CREATE UNIQUE INDEX ON person_stats_mv (total_amount);

DROP FUNCTION IF EXISTS get_homepage_stats();
CREATE OR REPLACE FUNCTION get_homepage_stats()
RETURNS TABLE(total_amount NUMERIC, entity_count BIGINT, grant_count BIGINT, person_count BIGINT, person_amount NUMERIC) AS $$
  SELECT
    h.total_amount, h.entity_count, h.grant_count,
    p.person_count, p.total_amount as person_amount
  FROM homepage_stats_mv h, person_stats_mv p;
$$ LANGUAGE sql SECURITY DEFINER STABLE;

REFRESH MATERIALIZED VIEW homepage_stats_mv;
REFRESH MATERIALIZED VIEW person_stats_mv;

-- Step 13: Clean up MRR-only entities with no grants
DELETE FROM entities WHERE total_grants = 0 AND total_amount = 0 AND cif IS NULL AND is_anonymized = FALSE;

-- Drop temp tables
DROP TABLE IF EXISTS cif_merge;
DROP TABLE IF EXISTS cif_canonical;

COMMIT;
