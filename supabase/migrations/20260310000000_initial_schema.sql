-- Menjometre Initial Schema
-- Observatori independent de subvencions publiques a Catalunya

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "pg_trgm"; -- For fuzzy name matching

-- ============================================================
-- Table: entities
-- Aggregated data per beneficiary entity (identified by CIF)
-- ============================================================
CREATE TABLE entities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cif TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  name_history JSONB DEFAULT '[]',
  total_amount DECIMAL(15,2) DEFAULT 0,
  total_grants INTEGER DEFAULT 0,
  first_grant_year INTEGER,
  last_grant_year INTEGER,
  menjometre_score DECIMAL(5,2) DEFAULT 0,
  score_volume DECIMAL(5,2) DEFAULT 0,
  score_concentration DECIMAL(5,2) DEFAULT 0,
  score_recurrence DECIMAL(5,2) DEFAULT 0,
  score_dominance DECIMAL(5,2) DEFAULT 0,
  score_accountability DECIMAL(5,2),
  accountability_ratio DECIMAL(5,2),
  beneficiary_type TEXT,
  is_observatory BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_entities_score ON entities(menjometre_score DESC);
CREATE INDEX idx_entities_cif ON entities(cif);
CREATE INDEX idx_entities_name_trgm ON entities USING GIN (name gin_trgm_ops);

-- ============================================================
-- Table: grants
-- Individual grant records from RAISC/SODA
-- ============================================================
CREATE TABLE grants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_id UUID REFERENCES entities(id) ON DELETE CASCADE,
  cif TEXT NOT NULL,
  amount DECIMAL(15,2) NOT NULL,
  department TEXT NOT NULL,
  sub_purpose TEXT,
  purpose TEXT,
  grant_year INTEGER,
  grant_date DATE,
  bdns_code TEXT,
  convocatoria TEXT,
  has_memoria BOOLEAN,
  memoria_url TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_grants_entity ON grants(entity_id);
CREATE INDEX idx_grants_year ON grants(grant_year);
CREATE INDEX idx_grants_department ON grants(department);
CREATE INDEX idx_grants_cif ON grants(cif);

-- Composite unique key for deduplication during sync
CREATE UNIQUE INDEX idx_grants_dedup ON grants(cif, bdns_code, amount, grant_date, department)
  WHERE bdns_code IS NOT NULL;

-- ============================================================
-- Table: entity_yearly_stats
-- Pre-aggregated stats per entity per year
-- ============================================================
CREATE TABLE entity_yearly_stats (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_id UUID REFERENCES entities(id) ON DELETE CASCADE,
  year INTEGER NOT NULL,
  total_amount DECIMAL(15,2) DEFAULT 0,
  grant_count INTEGER DEFAULT 0,
  departments TEXT[] DEFAULT '{}',
  purposes TEXT[] DEFAULT '{}',
  UNIQUE(entity_id, year)
);

-- ============================================================
-- Table: whistleblower_reports
-- Encrypted anonymous reports
-- ============================================================
CREATE TABLE whistleblower_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tracking_code TEXT UNIQUE NOT NULL,
  entity_cif TEXT,
  entity_name TEXT,
  encrypted_description TEXT NOT NULL,
  encrypted_evidence_urls TEXT[],
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'reviewing', 'verified', 'dismissed')),
  admin_notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_reports_tracking ON whistleblower_reports(tracking_code);
CREATE INDEX idx_reports_status ON whistleblower_reports(status);

-- ============================================================
-- Table: data_sync_log
-- Tracks SODA API sync runs
-- ============================================================
CREATE TABLE data_sync_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  started_at TIMESTAMPTZ DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  records_fetched INTEGER DEFAULT 0,
  records_processed INTEGER DEFAULT 0,
  records_skipped INTEGER DEFAULT 0,
  last_offset INTEGER DEFAULT 0,
  status TEXT DEFAULT 'running' CHECK (status IN ('running', 'completed', 'failed')),
  error_message TEXT
);

-- ============================================================
-- RLS Policies
-- ============================================================

-- Enable RLS on all tables
ALTER TABLE entities ENABLE ROW LEVEL SECURITY;
ALTER TABLE grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE entity_yearly_stats ENABLE ROW LEVEL SECURITY;
ALTER TABLE whistleblower_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE data_sync_log ENABLE ROW LEVEL SECURITY;

-- Public read access for data tables
CREATE POLICY "Public read entities" ON entities FOR SELECT TO anon USING (true);
CREATE POLICY "Public read grants" ON grants FOR SELECT TO anon USING (true);
CREATE POLICY "Public read yearly stats" ON entity_yearly_stats FOR SELECT TO anon USING (true);
CREATE POLICY "Public read sync log" ON data_sync_log FOR SELECT TO anon USING (true);

-- Service role full access for data tables
CREATE POLICY "Service write entities" ON entities FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY "Service write grants" ON grants FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY "Service write yearly stats" ON entity_yearly_stats FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY "Service write sync log" ON data_sync_log FOR ALL TO service_role USING (true) WITH CHECK (true);

-- Whistleblower: anonymous insert, authenticated read
CREATE POLICY "Anonymous submit reports" ON whistleblower_reports FOR INSERT TO anon WITH CHECK (true);
CREATE POLICY "Admin read reports" ON whistleblower_reports FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admin update reports" ON whistleblower_reports FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Service manage reports" ON whistleblower_reports FOR ALL TO service_role USING (true) WITH CHECK (true);
