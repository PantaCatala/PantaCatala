-- Enable RLS on BORME tables (previously had no row security)
ALTER TABLE borme_companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE borme_admin_spans ENABLE ROW LEVEL SECURITY;
ALTER TABLE borme_person_summary ENABLE ROW LEVEL SECURITY;
ALTER TABLE borme_import_log ENABLE ROW LEVEL SECURITY;

-- Public read access for BORME tables (public data from official registry)
CREATE POLICY "Public read borme_companies" ON borme_companies FOR SELECT USING (true);
CREATE POLICY "Public read borme_admin_spans" ON borme_admin_spans FOR SELECT USING (true);
CREATE POLICY "Public read borme_person_summary" ON borme_person_summary FOR SELECT USING (true);
CREATE POLICY "Public read borme_import_log" ON borme_import_log FOR SELECT USING (true);

-- Service role write access for BORME tables
CREATE POLICY "Service write borme_companies" ON borme_companies FOR ALL USING (auth.role() = 'service_role');
CREATE POLICY "Service write borme_admin_spans" ON borme_admin_spans FOR ALL USING (auth.role() = 'service_role');
CREATE POLICY "Service write borme_person_summary" ON borme_person_summary FOR ALL USING (auth.role() = 'service_role');
CREATE POLICY "Service write borme_import_log" ON borme_import_log FOR ALL USING (auth.role() = 'service_role');