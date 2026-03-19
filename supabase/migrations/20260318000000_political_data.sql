-- Political data tables for politician scoring system
-- Tables: politicians, political_declarations, political_conflicts, political_efecte_carrec

--------------------------------------------------------------------------------
-- 1. politicians
--------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS politicians (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  name_normalized TEXT NOT NULL,
  source TEXT NOT NULL,                    -- 'parlament', 'retribucions', 'activitats'
  deputy_code INTEGER,
  department TEXT,
  position TEXT,
  party TEXT,
  salary_eur NUMERIC(12,2),
  sex TEXT,
  appointment_date DATE,
  cessation_date DATE,
  -- Scoring components (0-100 scale each)
  peer_group TEXT,                         -- 'President', 'Conseller', 'Diputat', etc.
  years_in_office NUMERIC(6,2),           -- total years documented in public office
  political_seniority NUMERIC(6,2),       -- years since first documented public position
  continuity_ratio NUMERIC(5,3),          -- years_in_office / political_seniority (0-1)
  -- Scoring components (0-100 scale each)
  score_opacitat NUMERIC(5,2),
  score_xarxa_control NUMERIC(5,2),       -- renamed from score_conflicte
  score_efecte_carrec NUMERIC(5,2),
  score_acumulacio NUMERIC(5,2),
  score_retribucio NUMERIC(5,2),
  score_total NUMERIC(5,2),
  score_components INTEGER DEFAULT 0,
  is_highlighted BOOLEAN DEFAULT FALSE,   -- ≥2 components in top 10% or 1 in top 2%
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_politicians_name_source
  ON politicians(name_normalized, source);

CREATE INDEX IF NOT EXISTS idx_politicians_deputy_code
  ON politicians(deputy_code) WHERE deputy_code IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_politicians_score
  ON politicians(score_total DESC NULLS LAST) WHERE score_total IS NOT NULL;

--------------------------------------------------------------------------------
-- 2. political_declarations
--------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS political_declarations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  politician_id UUID NOT NULL REFERENCES politicians(id) ON DELETE CASCADE,
  deputy_code INTEGER NOT NULL,
  legislature INTEGER NOT NULL,
  declaration_date TEXT,
  source TEXT NOT NULL,                    -- 'live' | 'wayback'
  wayback_timestamp TEXT,
  -- Asset breakdown
  real_estate_count INTEGER DEFAULT 0,
  real_estate_total NUMERIC(14,2) DEFAULT 0,
  financial_assets_total NUMERIC(14,2) DEFAULT 0,
  vehicles_count INTEGER DEFAULT 0,
  debts_total NUMERIC(14,2) DEFAULT 0,
  -- Computed
  total_assets NUMERIC(14,2) DEFAULT 0,
  total_patrimony_net NUMERIC(14,2) DEFAULT 0,
  -- Raw data
  raw_data JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_political_decl_dedup
  ON political_declarations(deputy_code, legislature, source);

CREATE INDEX IF NOT EXISTS idx_political_decl_politician
  ON political_declarations(politician_id);

--------------------------------------------------------------------------------
-- 3. political_conflicts
--------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS political_conflicts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  politician_id UUID NOT NULL REFERENCES politicians(id) ON DELETE CASCADE,
  borme_person_name TEXT NOT NULL,
  company_name TEXT NOT NULL,
  company_nif TEXT NOT NULL,
  entity_id UUID,
  entity_name TEXT,
  borme_role TEXT NOT NULL,
  borme_role_type TEXT,                    -- 'institutional' | 'private' | 'unknown'
  date_start DATE,
  date_end DATE,
  is_institutional BOOLEAN DEFAULT FALSE,  -- institutional tie (by office) vs private
  grants_eur NUMERIC(14,2) DEFAULT 0,
  contracts_eur NUMERIC(14,2) DEFAULT 0,
  total_public_funds NUMERIC(14,2) DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_political_conflicts_politician
  ON political_conflicts(politician_id);

CREATE INDEX IF NOT EXISTS idx_political_conflicts_company
  ON political_conflicts(company_nif);

CREATE INDEX IF NOT EXISTS idx_political_conflicts_total
  ON political_conflicts(total_public_funds DESC);

CREATE INDEX IF NOT EXISTS idx_political_conflicts_institutional
  ON political_conflicts(is_institutional);

--------------------------------------------------------------------------------
-- 4. political_efecte_carrec
--------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS political_efecte_carrec (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  politician_id UUID NOT NULL REFERENCES politicians(id) ON DELETE CASCADE,
  earliest_legislature INTEGER NOT NULL,
  latest_legislature INTEGER NOT NULL,
  earliest_net NUMERIC(14,2) NOT NULL,
  latest_net NUMERIC(14,2) NOT NULL,
  change_eur NUMERIC(14,2) NOT NULL,
  change_pct NUMERIC(7,2),
  estimated_salary_total NUMERIC(14,2),
  efecte_ratio NUMERIC(7,2),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_political_ec_politician
  ON political_efecte_carrec(politician_id);

--------------------------------------------------------------------------------
-- 5. party_scores — aggregated scoring per party
--------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS party_scores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  party TEXT NOT NULL UNIQUE,
  entity_id UUID REFERENCES entities(id),     -- FK to party entity (is_partit_sindicat=true)
  entity_slug TEXT,
  -- Sample
  politician_count INTEGER DEFAULT 0,
  -- 4 dimensions of Índex Menjometre (0-100)
  idx_professionalization NUMERIC(5,2),        -- 35% weight
  idx_enrichment NUMERIC(5,2),                 -- 25% weight
  idx_influence NUMERIC(5,2),                  -- 25% weight
  idx_opacity NUMERIC(5,2),                    -- 15% weight
  -- Índex Menjometre composite (0-100)
  idx_menjometre NUMERIC(5,2),
  -- Submètriques
  median_years_in_office NUMERIC(6,2),
  pct_professional_politician NUMERIC(5,2),    -- % classified as "professional politician"
  median_continuity NUMERIC(5,3),
  median_efecte_ratio NUMERIC(7,2),
  pct_enrichment_outlier NUMERIC(5,2),         -- % with efecte_ratio > 2.0
  private_ties_per_capita NUMERIC(7,3),
  institutional_seats_per_capita NUMERIC(7,3),
  controlled_funds_per_capita NUMERIC(14,2),
  median_declaration_completeness NUMERIC(5,2),
  pct_incomplete_declaration NUMERIC(5,2),
  -- Informative (no weight)
  median_salary NUMERIC(12,2),
  total_salary_mass NUMERIC(14,2),
  pct_highlighted NUMERIC(5,2),                -- % flagged as "Destacat"
  idx_retribution NUMERIC(5,2),
  idx_outliers NUMERIC(5,2),
  idx_renewal NUMERIC(5,2),
  idx_transparency NUMERIC(5,2),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_party_scores_menjometre
  ON party_scores(idx_menjometre DESC NULLS LAST);

--------------------------------------------------------------------------------
-- RLS: public read, service_role write
--------------------------------------------------------------------------------
ALTER TABLE politicians ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public read politicians"
  ON politicians FOR SELECT USING (true);
CREATE POLICY "Service write politicians"
  ON politicians FOR ALL USING (auth.role() = 'service_role');

ALTER TABLE political_declarations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public read political_declarations"
  ON political_declarations FOR SELECT USING (true);
CREATE POLICY "Service write political_declarations"
  ON political_declarations FOR ALL USING (auth.role() = 'service_role');

ALTER TABLE political_conflicts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public read political_conflicts"
  ON political_conflicts FOR SELECT USING (true);
CREATE POLICY "Service write political_conflicts"
  ON political_conflicts FOR ALL USING (auth.role() = 'service_role');

ALTER TABLE political_efecte_carrec ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public read political_efecte_carrec"
  ON political_efecte_carrec FOR SELECT USING (true);
CREATE POLICY "Service write political_efecte_carrec"
  ON political_efecte_carrec FOR ALL USING (auth.role() = 'service_role');

ALTER TABLE party_scores ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public read party_scores"
  ON party_scores FOR SELECT USING (true);
CREATE POLICY "Service write party_scores"
  ON party_scores FOR ALL USING (auth.role() = 'service_role');
