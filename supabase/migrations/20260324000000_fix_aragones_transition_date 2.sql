-- Fix: Aragonès government transition cutoff from 2021-05-24 to 2021-05-26
-- The actual investiture was May 26, 2021 (not May 24)
-- This was a 2-day discrepancy in the original RPC

CREATE OR REPLACE FUNCTION public.appointees_by_year_and_govern()
RETURNS TABLE(year int, govern text, count bigint) LANGUAGE sql STABLE AS $$
  SELECT
    EXTRACT(YEAR FROM pp.start_date)::int AS year,
    CASE
      WHEN pp.start_date < '2016-01-14' THEN 'Mas (CiU)'
      WHEN pp.start_date < '2018-05-29' THEN 'Puigdemont (JxSí)'
      WHEN pp.start_date < '2021-05-26' THEN 'Torra/Aragonès (JxCat-ERC)'
      WHEN pp.start_date < '2024-08-12' THEN 'Aragonès (ERC-Junts)'
      ELSE 'Illa (PSC-Comuns)'
    END AS govern,
    COUNT(DISTINCT pp.politician_id) AS count
  FROM politician_positions pp
  WHERE pp.start_date IS NOT NULL
    AND pp.source NOT IN ('wikipedia', 'expresidents', 'diputacio_bcn', 'congreso', 'wikidata')
    AND EXTRACT(YEAR FROM pp.start_date) >= 2016
  GROUP BY 1, 2
  ORDER BY 1, 3 DESC;
$$;
