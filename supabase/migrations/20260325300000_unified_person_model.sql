-- Unified person model:
-- 1. Add name_tokens_sorted for dedup (handles BORME surname-first order)
-- 2. Add person_id FK to politicians
-- 3. Update get_person_profile to return source

BEGIN;

-- 1. Add sorted tokens for dedup
ALTER TABLE persons ADD COLUMN IF NOT EXISTS name_tokens_sorted TEXT;

-- 2. Add person_id FK to politicians (nullable, backfilled by build-persons.ts)
ALTER TABLE politicians ADD COLUMN IF NOT EXISTS person_id UUID REFERENCES persons(id);
CREATE INDEX IF NOT EXISTS idx_politicians_person_id
  ON politicians(person_id) WHERE person_id IS NOT NULL;

-- 3. Update get_person_profile to include source in return
DROP FUNCTION IF EXISTS get_person_profile(TEXT);
CREATE FUNCTION get_person_profile(p_person_name TEXT)
RETURNS TABLE(
  entity_id UUID, entity_slug TEXT, entity_name TEXT, entity_cif TEXT,
  total_amount NUMERIC, total_grants BIGINT, menjometre_score NUMERIC,
  total_contract_amount NUMERIC, total_contracts BIGINT, sole_source_pct NUMERIC,
  total_public_funds NUMERIC,
  roles TEXT, role_source TEXT, person_display_name TEXT,
  yearly_grants JSONB, yearly_financials JSONB, compensations JSONB
) AS $$
  WITH matched_person AS (
    SELECT id, name_normalized, name_display FROM persons
    WHERE lower(immutable_unaccent(name_display)) = lower(immutable_unaccent(p_person_name))
    LIMIT 1
  ),
  person_entities AS (
    SELECT DISTINCT per.entity_id AS eid,
      (SELECT r.role FROM person_entity_roles r
       WHERE r.person_id = (SELECT id FROM matched_person) AND r.entity_id = per.entity_id
         AND r.role IS NOT NULL AND r.role != ''
       ORDER BY CASE r.source
         WHEN 'executive_compensations' THEN 1
         WHEN 'electes_locals' THEN 2
         WHEN 'decision_makers' THEN 3
         WHEN 'borme' THEN 4 ELSE 5 END
       LIMIT 1
      ) AS best_role,
      (SELECT r.source FROM person_entity_roles r
       WHERE r.person_id = (SELECT id FROM matched_person) AND r.entity_id = per.entity_id
         AND r.role IS NOT NULL AND r.role != ''
       ORDER BY CASE r.source
         WHEN 'executive_compensations' THEN 1
         WHEN 'electes_locals' THEN 2
         WHEN 'decision_makers' THEN 3
         WHEN 'borme' THEN 4 ELSE 5 END
       LIMIT 1
      ) AS best_source
    FROM matched_person mp
    JOIN person_entity_roles per ON per.person_id = mp.id
  )
  SELECT e.id, COALESCE(e.cif, e.slug), e.name, e.cif,
    e.total_amount, e.total_grants::BIGINT, e.menjometre_score,
    e.total_contract_amount, e.total_contracts::BIGINT, e.sole_source_pct,
    e.total_public_funds,
    pe.best_role,
    pe.best_source,
    (SELECT mp.name_display FROM matched_person mp),
    COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'year', eys.year, 'amount', eys.total_amount, 'grants', eys.grant_count
    ) ORDER BY eys.year) FROM entity_yearly_stats eys WHERE eys.entity_id = e.id), '[]'::jsonb),
    COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'year', efy.year, 'revenue', efy.revenue,
      'personnel_cost', efy.personnel_cost, 'personnel_cost_pct', efy.personnel_cost_pct
    ) ORDER BY efy.year) FROM entity_financials_yearly efy WHERE efy.entity_id = e.id), '[]'::jsonb),
    COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'position', ec2.position, 'compensation', ec2.annual_compensation,
      'date', ec2.grant_date, 'confidence', 1
    )) FROM executive_compensations ec2
    WHERE ec2.entity_id = e.id
      AND ec2.person_name = (SELECT name_normalized FROM matched_person)
    ), '[]'::jsonb)
  FROM person_entities pe
  JOIN entities e ON e.id = pe.eid
  ORDER BY e.total_public_funds DESC;
$$ LANGUAGE SQL STABLE SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION get_person_profile(TEXT) TO anon, authenticated;

COMMIT;
