-- Phase 0: Materialized effective_party column
-- Eliminates 11K correlated subqueries per RPC call (900ms → 130ms)

-- 1. Add column
ALTER TABLE politicians ADD COLUMN IF NOT EXISTS effective_party TEXT;

-- 2. Index on politician_positions for appointing_party lookups
CREATE INDEX IF NOT EXISTS idx_pp_politician_appointing
  ON politician_positions(politician_id, appointing_party)
  WHERE appointing_party IS NOT NULL;

-- 3. Backfill: party (direct) > appointing_party (most recent position)
UPDATE politicians p
SET effective_party = COALESCE(
  NULLIF(p.party, 'NA'),
  (SELECT pp.appointing_party
   FROM politician_positions pp
   WHERE pp.politician_id = p.id
     AND pp.appointing_party IS NOT NULL
   ORDER BY pp.start_date DESC NULLS LAST
   LIMIT 1)
);

-- 4. Index for fast filtering + GROUP BY
CREATE INDEX IF NOT EXISTS idx_politicians_effective_party
  ON politicians(effective_party)
  WHERE effective_party IS NOT NULL;

-- 5. Trigger to maintain effective_party when appointing_party changes
CREATE OR REPLACE FUNCTION maintain_effective_party()
RETURNS TRIGGER AS $$
BEGIN
  UPDATE politicians
  SET effective_party = COALESCE(
    NULLIF(party, 'NA'),
    (SELECT pp.appointing_party
     FROM politician_positions pp
     WHERE pp.politician_id = NEW.politician_id
       AND pp.appointing_party IS NOT NULL
     ORDER BY pp.start_date DESC NULLS LAST
     LIMIT 1)
  )
  WHERE id = NEW.politician_id;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_maintain_effective_party ON politician_positions;
CREATE TRIGGER trg_maintain_effective_party
  AFTER INSERT OR UPDATE OF appointing_party ON politician_positions
  FOR EACH ROW EXECUTE FUNCTION maintain_effective_party();

-- 6. Also maintain when politicians.party changes
CREATE OR REPLACE FUNCTION maintain_effective_party_on_politician()
RETURNS TRIGGER AS $$
BEGIN
  NEW.effective_party := COALESCE(
    NULLIF(NEW.party, 'NA'),
    (SELECT pp.appointing_party
     FROM politician_positions pp
     WHERE pp.politician_id = NEW.id
       AND pp.appointing_party IS NOT NULL
     ORDER BY pp.start_date DESC NULLS LAST
     LIMIT 1)
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_maintain_effective_party_politician ON politicians;
CREATE TRIGGER trg_maintain_effective_party_politician
  BEFORE INSERT OR UPDATE OF party ON politicians
  FOR EACH ROW EXECUTE FUNCTION maintain_effective_party_on_politician();
