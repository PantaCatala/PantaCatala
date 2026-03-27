-- Personal eventual positions catalogue
-- Source: pgq8-2pgt (analisi.transparenciacatalunya.cat)
-- No individual names — position titles and department structure only

-- ============================================================
-- Table: personal_eventual_positions
-- Position catalogue (anonymous, no names)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.personal_eventual_positions (
  id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  year              INTEGER     NOT NULL,
  departament       TEXT        NOT NULL,
  nom_lloc          TEXT        NOT NULL,
  assim_retributiva TEXT,
  grup              TEXT,
  nivell            INTEGER,
  complement_espec  NUMERIC(12,2),
  codi              TEXT,
  source            TEXT        NOT NULL DEFAULT 'personal_eventual',
  created_at        TIMESTAMPTZ DEFAULT NOW(),

  CONSTRAINT personal_eventual_positions_year_codi_key UNIQUE (year, codi)
);

-- Indexes for common query patterns
CREATE INDEX IF NOT EXISTS idx_personal_eventual_year
  ON public.personal_eventual_positions (year);

CREATE INDEX IF NOT EXISTS idx_personal_eventual_departament
  ON public.personal_eventual_positions (departament);

CREATE INDEX IF NOT EXISTS idx_personal_eventual_year_dept
  ON public.personal_eventual_positions (year, departament);

-- ============================================================
-- Table: personal_eventual_politician_links
-- Links known politicians to catalogue positions
-- Separate table so links survive DELETE+re-INSERT sync cycles
-- ============================================================
CREATE TABLE IF NOT EXISTS public.personal_eventual_politician_links (
  year          INTEGER  NOT NULL,
  codi          TEXT     NOT NULL,
  politician_id UUID     NOT NULL REFERENCES public.politicians(id) ON DELETE CASCADE,
  linked_at     TIMESTAMPTZ DEFAULT NOW(),
  linked_by     TEXT,

  PRIMARY KEY (year, codi),
  FOREIGN KEY (year, codi)
    REFERENCES public.personal_eventual_positions (year, codi)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_pe_links_politician
  ON public.personal_eventual_politician_links (politician_id);

-- ============================================================
-- RLS: Enable + public read + service write
-- ============================================================
ALTER TABLE public.personal_eventual_positions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "personal_eventual_positions_public_read"
  ON public.personal_eventual_positions
  FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "personal_eventual_positions_service_write"
  ON public.personal_eventual_positions
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

ALTER TABLE public.personal_eventual_politician_links ENABLE ROW LEVEL SECURITY;

CREATE POLICY "personal_eventual_links_public_read"
  ON public.personal_eventual_politician_links
  FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "personal_eventual_links_service_write"
  ON public.personal_eventual_politician_links
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);
