-- Add match_confidence column if missing (added locally but not in a numbered migration)
DO $$ BEGIN
  ALTER TABLE executive_compensations ADD COLUMN IF NOT EXISTS match_confidence NUMERIC;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;

-- Add get_person_profile RPC (was only created locally, never in a migration)
CREATE OR REPLACE FUNCTION public.get_person_profile(p_person_name text)
RETURNS TABLE(
  entity_id uuid, entity_slug text, entity_name text, entity_cif text,
  total_amount numeric, total_grants bigint, menjometre_score numeric,
  roles text, yearly_grants jsonb, yearly_financials jsonb, compensations jsonb
)
LANGUAGE sql STABLE SECURITY DEFINER
AS $function$
  WITH person_entities AS (
    SELECT DISTINCT eid
    FROM entity_connections ec
    CROSS JOIN LATERAL (VALUES (ec.entity_id), (ec.related_entity_id)) AS t(eid)
    WHERE ec.connection_type = 'shared_person' AND ec.detail = p_person_name
    UNION
    SELECT DISTINCT entity_id AS eid
    FROM executive_compensations
    WHERE person_name = p_person_name
  )
  SELECT e.id, COALESCE(e.cif, e.slug), e.name, e.cif,
    e.total_amount, e.total_grants::BIGINT, e.menjometre_score,
    e.decision_makers,
    COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'year', eys.year, 'amount', eys.total_amount, 'grants', eys.grant_count
    ) ORDER BY eys.year) FROM entity_yearly_stats eys WHERE eys.entity_id = e.id), '[]'::jsonb),
    COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'year', efy.year, 'revenue', efy.revenue,
      'personnel_cost', efy.personnel_cost, 'personnel_cost_pct', efy.personnel_cost_pct
    ) ORDER BY efy.year) FROM entity_financials_yearly efy WHERE efy.entity_id = e.id), '[]'::jsonb),
    COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'position', ec2.position, 'compensation', ec2.annual_compensation,
      'date', ec2.grant_date, 'confidence', ec2.match_confidence
    )) FROM executive_compensations ec2
    WHERE ec2.entity_id = e.id AND ec2.person_name = p_person_name
    ), '[]'::jsonb)
  FROM entities e WHERE e.id IN (SELECT eid FROM person_entities)
  ORDER BY e.total_amount DESC;
$function$;
