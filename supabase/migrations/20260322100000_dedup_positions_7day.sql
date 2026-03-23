-- Clean remaining position duplicates within ±7 day windows.
-- Previous cleanup (20260321100000) handled exact date matches.
-- This catches positions that differ by a few days across sources.
-- Keeps highest-priority source (retribucions > directius_publics > parlament > ...).
-- Only 27 remaining duplicates.

-- Backup before delete
CREATE TABLE IF NOT EXISTS _backup_positions_dedup_7day AS
SELECT * FROM politician_positions WHERE id IN (
  SELECT id FROM (
    SELECT id,
      ROW_NUMBER() OVER (
        PARTITION BY politician_id,
          upper(left(COALESCE(position, ''), 25)),
          (EXTRACT(EPOCH FROM start_date)::bigint / (7*86400))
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
          salary_eur DESC NULLS LAST
      ) as rn
    FROM politician_positions
    WHERE start_date IS NOT NULL
  ) sub WHERE rn > 1
);

-- Delete lower-priority duplicates
DELETE FROM politician_positions WHERE id IN (
  SELECT id FROM (
    SELECT id,
      ROW_NUMBER() OVER (
        PARTITION BY politician_id,
          upper(left(COALESCE(position, ''), 25)),
          (EXTRACT(EPOCH FROM start_date)::bigint / (7*86400))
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
          salary_eur DESC NULLS LAST
      ) as rn
    FROM politician_positions
    WHERE start_date IS NOT NULL
  ) sub WHERE rn > 1
);
