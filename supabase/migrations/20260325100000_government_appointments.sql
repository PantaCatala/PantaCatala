-- Migration: Government appointments tracking
-- Adds a governments reference table and links politician_positions to the appointing government.
-- This enables answering "which government appointed this official?" using official public data.

--------------------------------------------------------------------------------
-- 1. Governments reference table
--------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.governments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  president TEXT NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE,
  coalition_parties TEXT[] NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Seed with Catalan governments (2012-present)
INSERT INTO public.governments (name, president, start_date, end_date, coalition_parties) VALUES
  ('Mas II (CiU)',              'Artur Mas',          '2012-12-24', '2016-01-13', ARRAY['CiU']),
  ('Puigdemont (JxSí)',         'Carles Puigdemont',  '2016-01-14', '2018-05-28', ARRAY['JxSí', 'CDC', 'ERC']),
  ('Torra (JxCat-ERC)',         'Quim Torra',         '2018-05-29', '2021-05-25', ARRAY['JxCat', 'ERC']),
  ('Aragonès (ERC-Junts)',      'Pere Aragonès',      '2021-05-26', '2024-08-11', ARRAY['ERC', 'Junts']),
  ('Illa (PSC-Comuns)',          'Salvador Illa',      '2024-08-12', NULL,         ARRAY['PSC', 'Comuns'])
ON CONFLICT (name) DO NOTHING;

-- RLS: public read
ALTER TABLE public.governments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS governments_read ON public.governments;
CREATE POLICY governments_read ON public.governments FOR SELECT USING (true);

GRANT SELECT ON public.governments TO anon, authenticated;

--------------------------------------------------------------------------------
-- 2. New columns on politician_positions
--------------------------------------------------------------------------------
ALTER TABLE public.politician_positions
  ADD COLUMN IF NOT EXISTS appointing_government_id UUID REFERENCES public.governments(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS appointment_source TEXT,
  ADD COLUMN IF NOT EXISTS acord_govern_code TEXT,
  ADD COLUMN IF NOT EXISTS acord_govern_url TEXT;

COMMENT ON COLUMN public.politician_positions.appointing_government_id IS 'FK to governments — which government made this appointment';
COMMENT ON COLUMN public.politician_positions.appointment_source IS 'How we know the appointing government: acord_govern | activitats | start_date_inferred';
COMMENT ON COLUMN public.politician_positions.acord_govern_code IS 'Acord del Govern reference (e.g. GOV/289/2025), nullable';
COMMENT ON COLUMN public.politician_positions.acord_govern_url IS 'Link to DOGC publication of the Acord, nullable';

-- Index for queries by government
CREATE INDEX IF NOT EXISTS idx_pp_appointing_gov
  ON public.politician_positions(appointing_government_id)
  WHERE appointing_government_id IS NOT NULL;

-- Index for queries by appointment source
CREATE INDEX IF NOT EXISTS idx_pp_appointment_source
  ON public.politician_positions(appointment_source)
  WHERE appointment_source IS NOT NULL;

--------------------------------------------------------------------------------
-- Rollback (manual):
-- DROP INDEX IF EXISTS idx_pp_appointment_source;
-- DROP INDEX IF EXISTS idx_pp_appointing_gov;
-- ALTER TABLE politician_positions DROP COLUMN IF EXISTS acord_govern_url;
-- ALTER TABLE politician_positions DROP COLUMN IF EXISTS acord_govern_code;
-- ALTER TABLE politician_positions DROP COLUMN IF EXISTS appointment_source;
-- ALTER TABLE politician_positions DROP COLUMN IF EXISTS appointing_government_id;
-- DROP TABLE IF EXISTS governments;
--------------------------------------------------------------------------------
