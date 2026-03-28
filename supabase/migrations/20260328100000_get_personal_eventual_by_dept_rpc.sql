-- RPC: get_personal_eventual_by_dept
-- Returns personal eventual positions aggregated by department
-- Salary estimate via assim_retributiva → base salary + complement_espec

DROP FUNCTION IF EXISTS public.get_personal_eventual_by_dept(integer);

CREATE OR REPLACE FUNCTION public.get_personal_eventual_by_dept(
  p_year INTEGER DEFAULT NULL
)
RETURNS TABLE(
  departament       TEXT,
  total_places      BIGINT,
  places_amb_nom    BIGINT,
  cost_estimat_eur  NUMERIC
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO ''
SET statement_timeout TO '5s'
AS $$
  WITH target_year AS (
    SELECT COALESCE(p_year, MAX(year)) AS yr
    FROM public.personal_eventual_positions
  ),
  salary_base (grad, base_eur) AS (
    VALUES
      ('A1', 15917),
      ('A2', 13762),
      ('C1', 11065),
      ('C2',  9896)
  )
  SELECT
    p.departament,
    COUNT(*)::BIGINT                                                   AS total_places,
    COUNT(l.politician_id)::BIGINT                                     AS places_amb_nom,
    ROUND(
      SUM(COALESCE(sb.base_eur, 9896) + COALESCE(p.complement_espec, 0))::NUMERIC,
      0
    )                                                                  AS cost_estimat_eur
  FROM public.personal_eventual_positions p
  CROSS JOIN target_year t
  LEFT JOIN public.personal_eventual_politician_links l
    ON l.year = p.year AND l.codi = p.codi
  LEFT JOIN salary_base sb
    ON sb.grad = p.assim_retributiva
  WHERE p.year = t.yr
  GROUP BY p.departament
  ORDER BY total_places DESC;
$$;

GRANT EXECUTE ON FUNCTION public.get_personal_eventual_by_dept(integer) TO anon, authenticated;
