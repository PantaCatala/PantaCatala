-- Cleanup duplicate politician_positions across sources.
-- Same position from multiple sources (retribucions, activitats, wikidata, etc.)
-- should be stored once, keeping the row from the highest-priority source.
--
-- Priority: retribucions(5) > directius_publics(4) > parlament/historic_consellers/expresidents(3)
--           > activitats/gobierto(2) > diputacio_bcn/wikidata(1) > wikipedia(0)

-- Helper function to normalize position names for dedup grouping
CREATE OR REPLACE FUNCTION normalize_position(pos TEXT) RETURNS TEXT AS $$
BEGIN
  RETURN LEFT(
    REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
      UPPER(TRANSLATE(COALESCE(pos,''), 'àèéíïòóúüç·ÀÈÉÍÏÒÓÚÜÇ', 'aeeiioouurcAEEIIOOUURC')),
      'CONSELLERA', 'CONSELLER'),
      'REGIDORA', 'REGIDOR'),
      'ALCALDESSA', 'ALCALDE'),
      'DIPUTADA', 'DIPUTAT'),
      'PRESIDENTA', 'PRESIDENT'),
      '/A ', ' '),
      '/A', '')
    , 25);
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- Delete duplicate positions, keeping the one from the highest-priority source
WITH grouped AS (
  SELECT id,
    ROW_NUMBER() OVER (
      PARTITION BY politician_id, COALESCE(start_date, '1900-01-01'), normalize_position(position)
      ORDER BY
        CASE source
          WHEN 'retribucions' THEN 5
          WHEN 'directius_publics' THEN 4
          WHEN 'parlament' THEN 3
          WHEN 'historic_consellers' THEN 3
          WHEN 'expresidents' THEN 3
          WHEN 'activitats' THEN 2
          WHEN 'gobierto' THEN 2
          WHEN 'diputacio_bcn' THEN 1
          WHEN 'wikidata' THEN 1
          WHEN 'wikipedia' THEN 0
          ELSE 0
        END DESC,
        salary_eur DESC NULLS LAST,
        CHAR_LENGTH(COALESCE(position,'')) DESC
    ) as rn
  FROM politician_positions
)
DELETE FROM politician_positions WHERE id IN (
  SELECT id FROM grouped WHERE rn > 1
);
