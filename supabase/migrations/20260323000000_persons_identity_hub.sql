-- Persons Identity Hub: link politicians to persons table
-- Plan A: single FK (politicians.person_id → persons.id)
-- See: docs/plans/2026-03-23-feat-persons-identity-hub-political-verify-plan.md

-- 1. Add person_id FK to politicians (with explicit constraint name)
ALTER TABLE politicians
  ADD COLUMN IF NOT EXISTS person_id UUID
  CONSTRAINT fk_politicians_person_id REFERENCES persons(id);

CREATE INDEX IF NOT EXISTS idx_politicians_person_id ON politicians(person_id);

-- 2. Canonical SQL normalization function
-- Must produce byte-identical output to TS normalizeName() in scripts/lib/normalize.ts
-- Reuses existing immutable_unaccent() wrapper from 20260317000000_persons_table.sql
CREATE OR REPLACE FUNCTION public.normalize_person_name(input text)
RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT AS $$
  SELECT trim(regexp_replace(
    regexp_replace(
      regexp_replace(
        upper(public.immutable_unaccent(input)),
        '[^A-Z0-9]', ' ', 'g'           -- keep only A-Z and digits
      ),
      '\mI\M', ' ', 'g'                  -- strip standalone Catalan "I"
    ),
    '\s+', ' ', 'g'                      -- collapse whitespace
  ))
$$;

GRANT EXECUTE ON FUNCTION public.normalize_person_name(text) TO anon, authenticated;
