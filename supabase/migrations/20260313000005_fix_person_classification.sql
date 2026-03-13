-- Fix person classification: PFA contains many companies, not just persons
-- Exclude entities with company name patterns from is_person = true

-- 1. Remove company-like entities from is_person
UPDATE entities SET is_person = false
WHERE is_person = true
  AND (name ~* '(S\.?L\.?U?\y|S\.?A\.?\y|S\.?C\.?C\.?L|S\.?COOP|FUNDACI|ASSOCI|EMPRESA|CORPORACI|SOCIETA|AJUNTAMENT|CONSELL|INSTITUT|CONSORCI|DIPUTACI|COOPERATIV|FEDERACI|S\.?C\.?P|HOSPITAL|UNIVERSIT|PATRONAT|UNICEF|UNRWA|,S\y|AUDIOVISUAL|GRUP\y|SERVEI|SDAD|COOP|LTDA)');

-- 2. Mark FSA (anonymized physical persons) as persons
UPDATE entities SET is_person = true WHERE beneficiary_type = 'FSA';

-- 3. Refresh materialized views affected by person reclassification
REFRESH MATERIALIZED VIEW CONCURRENTLY homepage_stats_mv;
REFRESH MATERIALIZED VIEW CONCURRENTLY person_stats_mv;

-- 4. Update get_category_total to match the same exclusion logic
CREATE OR REPLACE FUNCTION get_category_total(p_type TEXT DEFAULT '')
RETURNS NUMERIC AS $$
  SELECT COALESCE(SUM(total_amount), 0)
  FROM entities
  WHERE total_amount > 0
    AND is_anonymized = false
    AND CASE
      WHEN p_type = 'persones' THEN is_person = true
      WHEN p_type = 'fundacions' THEN is_person = false AND name ILIKE '%FUNDACI%'
      WHEN p_type = 'tercer-sector' THEN is_person = false AND is_tercer_sector = true
      WHEN p_type = 'observatoris' THEN is_person = false AND is_observatory = true
      WHEN p_type = 'premsa' THEN is_person = false AND is_premsa = true
      ELSE is_person = false
    END;
$$ LANGUAGE sql SECURITY DEFINER STABLE;
