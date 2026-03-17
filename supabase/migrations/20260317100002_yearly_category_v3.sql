-- RPC function for yearly totals by entity category (v3: add premsa, persones, partits_sindicats)
CREATE OR REPLACE FUNCTION get_yearly_by_category()
RETURNS TABLE(
  year INT,
  total NUMERIC,
  fundacions NUMERIC,
  tercer_sector NUMERIC,
  observatoris NUMERIC,
  empreses NUMERIC,
  premsa NUMERIC,
  persones NUMERIC,
  partits_sindicats NUMERIC
) AS $$
  SELECT
    ys.year::INT,
    SUM(ys.total_amount) as total,
    SUM(CASE WHEN e.name ILIKE '%fundaci%' THEN ys.total_amount ELSE 0 END) as fundacions,
    SUM(CASE WHEN e.is_tercer_sector = true THEN ys.total_amount ELSE 0 END) as tercer_sector,
    SUM(CASE WHEN e.is_observatory = true THEN ys.total_amount ELSE 0 END) as observatoris,
    SUM(CASE WHEN e.beneficiary_type IN ('PFA', 'GRA') THEN ys.total_amount ELSE 0 END) as empreses,
    SUM(CASE WHEN e.is_premsa = true THEN ys.total_amount ELSE 0 END) as premsa,
    SUM(CASE WHEN e.is_person = true THEN ys.total_amount ELSE 0 END) as persones,
    SUM(CASE WHEN e.is_partit_sindicat = true THEN ys.total_amount ELSE 0 END) as partits_sindicats
  FROM entity_yearly_stats ys
  JOIN entities e ON e.id = ys.entity_id
  WHERE e.total_grants > 0
  GROUP BY ys.year
  ORDER BY ys.year;
$$ LANGUAGE sql SECURITY DEFINER STABLE;

GRANT EXECUTE ON FUNCTION get_yearly_by_category() TO anon, authenticated;
