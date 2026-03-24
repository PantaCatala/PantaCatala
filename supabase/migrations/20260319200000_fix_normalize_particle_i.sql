-- Fix: Remove Catalan particle "i" from name_normalized to merge ~182 duplicates.
-- The "i" conjunction ("Parlon i Gil" vs "PARLON GIL") caused separate records.
--
-- Strategy: compute new_normalized, merge duplicates (including same-source collisions),
-- then update name_normalized on survivors.
-- Source priority: parlament=1, 3cat=2, gobierto=3, activitats=4, retribucions=5, wikipedia=6

DO $$
DECLARE
  rec RECORD;
  winner_id UUID;
  loser_id UUID;
  merged_count INT := 0;
BEGIN
  -- Create temp table with new normalized names
  CREATE TEMP TABLE _norm AS
  SELECT id, name_normalized AS old_norm,
    TRIM(REGEXP_REPLACE(
      REGEXP_REPLACE(
        REGEXP_REPLACE(
          UPPER(TRANSLATE(name,
            'àáâãäåèéêëìíîïòóôõöùúûüçñÀÁÂÃÄÅÈÉÊËÌÍÎÏÒÓÔÕÖÙÚÛÜÇÑ',
            'aaaaaaeeeeiiiioooooouuuucnAAAAAAEEEEIIIIOOOOOUUUUCN')),
          '[^A-Z0-9]', ' ', 'g'),
        '\mI\M', ' ', 'g'),
      '\s+', ' ', 'g')) AS new_norm
  FROM politicians;

  -- Find groups that will have duplicates after re-normalization
  -- (either cross-source or same-source collisions)
  FOR rec IN
    SELECT n.new_norm, array_agg(p.id ORDER BY
      CASE p.source
        WHEN 'parlament' THEN 1
        WHEN '3cat' THEN 2
        WHEN 'gobierto' THEN 3
        WHEN 'activitats' THEN 4
        WHEN 'retribucions' THEN 5
        WHEN 'wikipedia' THEN 6
        ELSE 99
      END,
      (CASE WHEN p.salary_eur IS NOT NULL THEN 1 ELSE 0 END
       + CASE WHEN p.appointment_date IS NOT NULL THEN 1 ELSE 0 END
       + CASE WHEN p.party IS NOT NULL AND p.party != 'NA' THEN 1 ELSE 0 END
       + CASE WHEN p.years_in_office IS NOT NULL THEN 1 ELSE 0 END) DESC
    ) AS ids
    FROM _norm n
    JOIN politicians p ON p.id = n.id
    GROUP BY n.new_norm
    HAVING COUNT(*) > 1
  LOOP
    winner_id := rec.ids[1];

    FOR i IN 2..array_length(rec.ids, 1) LOOP
      loser_id := rec.ids[i];

      -- Merge fields winner is missing from loser
      UPDATE politicians SET
        salary_eur = COALESCE(politicians.salary_eur, l.salary_eur),
        appointment_date = CASE
          WHEN politicians.appointment_date IS NULL THEN l.appointment_date
          WHEN l.appointment_date IS NOT NULL AND l.appointment_date < politicians.appointment_date THEN l.appointment_date
          ELSE politicians.appointment_date
        END,
        cessation_date = CASE
          WHEN politicians.cessation_date IS NULL AND l.cessation_date IS NOT NULL THEN l.cessation_date
          WHEN l.cessation_date IS NOT NULL AND l.cessation_date > COALESCE(politicians.cessation_date, '1900-01-01') THEN l.cessation_date
          ELSE politicians.cessation_date
        END,
        department = COALESCE(politicians.department, l.department),
        position = COALESCE(politicians.position, l.position),
        party = CASE WHEN politicians.party IS NULL OR politicians.party = 'NA' THEN NULLIF(l.party, 'NA') ELSE politicians.party END,
        sex = COALESCE(politicians.sex, l.sex),
        deputy_code = COALESCE(politicians.deputy_code, l.deputy_code),
        peer_group = COALESCE(politicians.peer_group, l.peer_group),
        updated_at = NOW()
      FROM politicians l
      WHERE politicians.id = winner_id AND l.id = loser_id;

      -- Re-point declarations (skip if duplicate key)
      UPDATE political_declarations SET politician_id = winner_id
      WHERE politician_id = loser_id
      AND NOT EXISTS (
        SELECT 1 FROM political_declarations pd2
        WHERE pd2.politician_id = winner_id
        AND pd2.deputy_code = political_declarations.deputy_code
        AND pd2.legislature = political_declarations.legislature
        AND pd2.source = political_declarations.source
      );

      -- Re-point conflicts (skip if duplicate)
      UPDATE political_conflicts SET politician_id = winner_id
      WHERE politician_id = loser_id
      AND NOT EXISTS (
        SELECT 1 FROM political_conflicts pc2
        WHERE pc2.politician_id = winner_id
        AND pc2.company_nif = political_conflicts.company_nif
        AND pc2.borme_role = political_conflicts.borme_role
      );

      -- Re-point efecte_carrec (skip if duplicate)
      UPDATE political_efecte_carrec SET politician_id = winner_id
      WHERE politician_id = loser_id
      AND NOT EXISTS (
        SELECT 1 FROM political_efecte_carrec pe2
        WHERE pe2.politician_id = winner_id
      );

      -- Delete loser (CASCADE will clean orphaned children)
      DELETE FROM politicians WHERE id = loser_id;
      merged_count := merged_count + 1;
    END LOOP;
  END LOOP;

  -- Now update name_normalized on all survivors (safe — no more duplicates)
  UPDATE politicians p SET
    name_normalized = n.new_norm,
    updated_at = NOW()
  FROM _norm n
  WHERE p.id = n.id AND p.name_normalized != n.new_norm;

  DROP TABLE _norm;

  RAISE NOTICE 'Merged % duplicate politician records', merged_count;
END $$;
