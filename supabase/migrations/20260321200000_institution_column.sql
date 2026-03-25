-- Add institution column to politicians and politician_positions
-- Tracks which institution the politician serves in:
-- 'Parlament de Catalunya', 'Congrés dels Diputats', 'Senat d'Espanya',
-- 'Generalitat de Catalunya', 'Sector públic de la Generalitat',
-- 'Govern d'Espanya', 'Ajuntament', 'Diputació provincial', 'Parlament Europeu'

ALTER TABLE politicians ADD COLUMN IF NOT EXISTS institution TEXT;
ALTER TABLE politician_positions ADD COLUMN IF NOT EXISTS institution TEXT;

-- Populate politicians.institution from source
UPDATE politicians SET institution = CASE
  WHEN source = 'parlament' THEN 'Parlament de Catalunya'
  WHEN source = 'congreso' THEN 'Congrés dels Diputats'
  WHEN source = 'diputacio_bcn' THEN 'Ajuntament'
  WHEN source IN ('retribucions', 'activitats', 'gobierto', 'historic_consellers', 'expresidents', 'wikipedia') THEN 'Generalitat de Catalunya'
  WHEN source = 'directius_publics' THEN 'Sector públic de la Generalitat'
  WHEN source = 'senado' THEN 'Senat d''Espanya'
  ELSE NULL
END
WHERE institution IS NULL;

-- Populate politician_positions.institution from source + position text
UPDATE politician_positions SET institution = CASE
  WHEN source = 'parlament' THEN 'Parlament de Catalunya'
  WHEN source = 'congreso' THEN 'Congrés dels Diputats'
  WHEN source = 'diputacio_bcn' THEN 'Ajuntament'
  WHEN source IN ('retribucions', 'activitats', 'historic_consellers', 'gobierto', 'expresidents', 'wikipedia') THEN 'Generalitat de Catalunya'
  WHEN source = 'directius_publics' THEN 'Sector públic de la Generalitat'
  WHEN source = 'senado' THEN 'Senat d''Espanya'
  ELSE NULL
END
WHERE institution IS NULL AND source != 'wikidata';

-- Wikidata positions: infer institution from position text
UPDATE politician_positions SET institution = CASE
  WHEN position ILIKE '%parlament de catalunya%' THEN 'Parlament de Catalunya'
  WHEN position ILIKE '%congrés%' OR position ILIKE '%congreso%' THEN 'Congrés dels Diputats'
  WHEN position ILIKE '%senat%' OR position ILIKE '%senador%' THEN 'Senat d''Espanya'
  WHEN position ILIKE '%president%generalitat%' OR position ILIKE '%conseller%' OR position ILIKE '%portaveu%' THEN 'Generalitat de Catalunya'
  WHEN position ILIKE '%ministr%' THEN 'Govern d''Espanya'
  WHEN position ILIKE '%alcald%' OR position ILIKE '%regidor%' OR position ILIKE '%tinent%' THEN 'Ajuntament'
  WHEN position ILIKE '%diputat provincial%' THEN 'Diputació provincial'
  WHEN position ILIKE '%europeu%' OR position ILIKE '%european%' THEN 'Parlament Europeu'
  ELSE NULL
END
WHERE source = 'wikidata' AND institution IS NULL;
