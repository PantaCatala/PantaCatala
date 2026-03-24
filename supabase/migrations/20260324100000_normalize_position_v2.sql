-- Improved position normalization for cross-source deduplication
-- Extends normalize_position() with: more gender variants, /DA suffix,
-- directora/secretaria handling, 40-char truncation, GRAL abbreviation

CREATE OR REPLACE FUNCTION public.normalize_position_v2(pos text)
RETURNS text LANGUAGE plpgsql IMMUTABLE AS $function$
DECLARE
  n text;
BEGIN
  -- 1. Uppercase + strip diacritics via TRANSLATE (same as v1)
  n := UPPER(TRANSLATE(COALESCE(pos, ''),
    'àèéíïòóúüç·ÀÈÉÍÏÒÓÚÜÇ', 'aeeiioouurcAEEIIOOUURC'));

  -- 2. Strip gender suffixes (order matters: longer patterns first)
  n := REPLACE(n, 'CONSELLERA', 'CONSELLER');
  n := REPLACE(n, 'DIRECTORA', 'DIRECTOR');
  n := REPLACE(n, 'SECRETARIA', 'SECRETARI');
  n := REPLACE(n, 'DELEGADA', 'DELEGAT');
  n := REPLACE(n, 'PRESIDENTA', 'PRESIDENT');
  n := REPLACE(n, 'REGIDORA', 'REGIDOR');
  n := REPLACE(n, 'ALCALDESSA', 'ALCALDE');
  n := REPLACE(n, 'DIPUTADA', 'DIPUTAT');
  n := REPLACE(n, 'TINENTA', 'TINENT');
  n := REPLACE(n, 'GERENT ', 'GERENT '); -- no-op, already neutral

  -- 3. Strip /A, /DA, /ES suffixes
  n := REGEXP_REPLACE(n, '/D?A\b', '', 'g');
  n := REGEXP_REPLACE(n, '/ES\b', '', 'g');

  -- 4. Normalize abbreviations
  n := REGEXP_REPLACE(n, '\bGRAL\.?\b', 'GENERAL', 'g');
  n := REGEXP_REPLACE(n, '\bDPTO\.?\b', 'DEPARTAMENT', 'g');

  -- 5. Collapse whitespace + trim
  n := TRIM(REGEXP_REPLACE(n, '\s+', ' ', 'g'));

  -- 6. Truncate to 40 chars (more context than v1's 25)
  RETURN LEFT(n, 40);
END;
$function$;

-- Role prefix extraction for matching generic gobierto names to full titles
CREATE OR REPLACE FUNCTION public.extract_role_prefix(pos text)
RETURNS text LANGUAGE plpgsql IMMUTABLE AS $function$
DECLARE
  n text;
BEGIN
  n := normalize_position_v2(pos);

  -- Match role classes (most specific first)
  IF n LIKE 'DIRECTOR GENERAL%' THEN RETURN 'DIRECTOR GENERAL';
  ELSIF n LIKE 'DIRECTOR DE SERVEIS%' THEN RETURN 'DIRECTOR DE SERVEIS';
  ELSIF n LIKE 'DIRECTOR EXECUTIU%' THEN RETURN 'DIRECTOR EXECUTIU';
  ELSIF n LIKE 'DIRECTOR%' THEN RETURN 'DIRECTOR';
  ELSIF n LIKE 'SECRETARI GENERAL%' THEN RETURN 'SECRETARI GENERAL';
  ELSIF n LIKE 'SECRETARI%' THEN RETURN 'SECRETARI';
  ELSIF n LIKE 'CONSELLER%' THEN RETURN 'CONSELLER';
  ELSIF n LIKE 'DELEGAT%' THEN RETURN 'DELEGAT';
  ELSIF n LIKE 'PRESIDENT%' THEN RETURN 'PRESIDENT';
  ELSIF n LIKE 'VICEPRESIDENT%' THEN RETURN 'VICEPRESIDENT';
  ELSIF n LIKE 'DIPUTAT%' THEN RETURN 'DIPUTAT';
  ELSIF n LIKE 'REGIDOR%' THEN RETURN 'REGIDOR';
  ELSIF n LIKE 'ALCALDE%' THEN RETURN 'ALCALDE';
  ELSIF n LIKE 'TINENT%' THEN RETURN 'TINENT';
  ELSIF n LIKE 'GERENT%' THEN RETURN 'GERENT';
  ELSIF n LIKE 'SUBDIRECTOR%' THEN RETURN 'SUBDIRECTOR';
  ELSIF n LIKE 'CAP DE%' THEN RETURN 'CAP';
  ELSIF n LIKE 'RESPONSABLE%' THEN RETURN 'RESPONSABLE';
  ELSIF n LIKE 'COORDINADOR%' THEN RETURN 'COORDINADOR';
  ELSE RETURN LEFT(n, 20);
  END IF;
END;
$function$;

GRANT EXECUTE ON FUNCTION normalize_position_v2(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION extract_role_prefix(text) TO anon, authenticated;
