-- Fix: appointees_by_year_and_govern was including diputacio_bcn (3,230 municipal reps)
-- and congreso/wikidata positions, inflating the chart (e.g. 2023 showed 3,370 instead of ~140).
-- These are elected local/national officials, not Generalitat appointments.

CREATE OR REPLACE FUNCTION public.appointees_by_year_and_govern()
RETURNS TABLE(year integer, govern text, count bigint)
LANGUAGE sql STABLE
AS $function$
  SELECT
    EXTRACT(YEAR FROM pp.start_date)::int as year,
    CASE
      WHEN pp.start_date < '2016-01-14' THEN 'Mas (CiU)'
      WHEN pp.start_date < '2018-05-29' THEN 'Puigdemont (JxSí)'
      WHEN pp.start_date < '2021-05-24' THEN 'Torra/Aragonès (JxCat-ERC)'
      WHEN pp.start_date < '2024-08-12' THEN 'Aragonès (ERC-Junts)'
      ELSE 'Illa (PSC-Comuns)'
    END as govern,
    COUNT(DISTINCT pp.politician_id) as count
  FROM politician_positions pp
  WHERE pp.start_date IS NOT NULL
    AND pp.source NOT IN ('wikipedia', 'expresidents', 'diputacio_bcn', 'congreso', 'wikidata')
    AND EXTRACT(YEAR FROM pp.start_date) >= 2016
  GROUP BY 1, 2
  ORDER BY 1, 3 DESC;
$function$;
