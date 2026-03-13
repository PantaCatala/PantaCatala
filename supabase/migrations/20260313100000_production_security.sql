-- Production security hardening
-- Enable RLS on all tables that were missing it, restrict dangerous functions

-- ============================================================
-- 1. Enable RLS on unprotected tables
-- ============================================================

-- territorial_mapping
ALTER TABLE territorial_mapping ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public read territorial" ON territorial_mapping FOR SELECT TO anon USING (true);
CREATE POLICY "Service write territorial" ON territorial_mapping FOR ALL TO service_role USING (true) WITH CHECK (true);

-- slug_redirects
ALTER TABLE slug_redirects ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public read redirects" ON slug_redirects FOR SELECT TO anon USING (true);
CREATE POLICY "Service write redirects" ON slug_redirects FOR ALL TO service_role USING (true) WITH CHECK (true);

-- entity_connections
ALTER TABLE entity_connections ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public read connections" ON entity_connections FOR SELECT TO anon USING (true);
CREATE POLICY "Service write connections" ON entity_connections FOR ALL TO service_role USING (true) WITH CHECK (true);

-- executive_compensations
ALTER TABLE executive_compensations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public read compensations" ON executive_compensations FOR SELECT TO anon USING (true);
CREATE POLICY "Service write compensations" ON executive_compensations FOR ALL TO service_role USING (true) WITH CHECK (true);

-- ============================================================
-- 2. Restrict dangerous write functions to service_role only
-- ============================================================

REVOKE EXECUTE ON FUNCTION aggregate_entity_stats() FROM anon, authenticated, public;
REVOKE EXECUTE ON FUNCTION calculate_entity_scores(INTEGER, NUMERIC, NUMERIC) FROM anon, authenticated, public;
REVOKE EXECUTE ON FUNCTION bulk_insert_grants(JSONB) FROM anon, authenticated, public;

-- ============================================================
-- 3. Grant missing read function access
-- ============================================================

GRANT EXECUTE ON FUNCTION get_executive_compensations(UUID) TO anon, authenticated;

-- ============================================================
-- 4. Remove whistleblower anonymous INSERT (disabled for now)
-- ============================================================

DROP POLICY IF EXISTS "Anonymous submit reports" ON whistleblower_reports;
