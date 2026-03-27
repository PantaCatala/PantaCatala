-- Centralized source scope definitions for /politica hub
-- All RPCs and scripts should reference this function instead of hardcoding source lists

CREATE OR REPLACE FUNCTION public.politica_sources()
RETURNS TEXT[] LANGUAGE sql STABLE AS $$
  SELECT ARRAY[
    'parlament', 'retribucions', 'activitats',
    'gobierto', 'directius_publics',
    'historic_consellers', 'wikipedia'
  ]
$$;

GRANT EXECUTE ON FUNCTION public.politica_sources() TO anon, authenticated;
