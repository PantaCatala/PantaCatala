-- Mamellometre v1: Person-unique model with is_active from positions
-- Split into separate steps per migration-expert recommendation

-- Step 1: Add new columns (DDL — instant on PG11+)
ALTER TABLE politicians ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT false;
ALTER TABLE politicians ADD COLUMN IF NOT EXISTS pctl_rank SMALLINT;
ALTER TABLE politicians ADD COLUMN IF NOT EXISTS borme_company_count INT DEFAULT 0;
ALTER TABLE politicians ADD COLUMN IF NOT EXISTS borme_private_tie_count INT DEFAULT 0;
ALTER TABLE politicians ADD COLUMN IF NOT EXISTS borme_public_funds_eur NUMERIC(14,2) DEFAULT 0;

-- Step 2: Add partial unique index for person-unique model
-- Pre-check: 0 duplicates verified before running this migration
-- Keep old index until new one is confirmed working
CREATE UNIQUE INDEX IF NOT EXISTS idx_politicians_name_unique
  ON politicians (name_normalized)
  WHERE source NOT IN ('diputacio_bcn', 'congreso');

-- Drop old index only after new one succeeds
DROP INDEX IF EXISTS idx_politicians_name_source;

-- Step 3: Compute is_active from positions
-- A politician is active if they have ANY position with end_date IS NULL
-- from a reliable source (excludes wikipedia/wikidata which lack cessation data)
UPDATE politicians p SET is_active = EXISTS (
  SELECT 1 FROM politician_positions pp
  WHERE pp.politician_id = p.id
  AND pp.end_date IS NULL
  AND pp.source NOT IN ('diputacio_bcn', 'congreso', 'wikipedia', 'wikidata')
);

-- Step 4: Derive current position/salary/department from highest-priority active position
UPDATE politicians p SET
  position = sub.position,
  department = sub.department,
  salary_eur = COALESCE(sub.salary_eur, p.salary_eur),
  institution = sub.institution
FROM (
  SELECT DISTINCT ON (politician_id)
    politician_id, position, department, salary_eur, institution
  FROM politician_positions
  WHERE end_date IS NULL
  AND source NOT IN ('diputacio_bcn', 'congreso', 'wikipedia', 'wikidata')
  ORDER BY politician_id,
    CASE source
      WHEN 'retribucions' THEN 5
      WHEN 'directius_publics' THEN 4
      WHEN 'parlament' THEN 3
      WHEN 'historic_consellers' THEN 3
      WHEN 'expresidents' THEN 3
      WHEN 'activitats' THEN 2
      WHEN 'gobierto' THEN 2
      ELSE 1
    END DESC,
    start_date DESC NULLS LAST
) sub
WHERE sub.politician_id = p.id;

-- Step 5: Compute BORME summary fields
UPDATE politicians p SET
  borme_company_count = sub.companies,
  borme_private_tie_count = sub.private_ties,
  borme_public_funds_eur = sub.public_funds
FROM (
  SELECT politician_id,
    count(DISTINCT company_nif) as companies,
    count(*) FILTER (WHERE NOT is_institutional) as private_ties,
    COALESCE(SUM(total_public_funds), 0) as public_funds
  FROM political_conflicts
  GROUP BY politician_id
) sub
WHERE sub.politician_id = p.id;

-- Step 6: Deprecate old score columns
COMMENT ON COLUMN politicians.score_total IS 'DEPRECATED v1: replaced by pctl_rank (percentile of accumulated years)';
COMMENT ON COLUMN politicians.score_opacitat IS 'DEPRECATED v1: informational only';
COMMENT ON COLUMN politicians.score_retribucio IS 'DEPRECATED v1: never implemented';
COMMENT ON COLUMN politicians.score_xarxa_control IS 'DEPRECATED v1: informational only';
