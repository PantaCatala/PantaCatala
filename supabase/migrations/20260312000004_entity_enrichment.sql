-- Entity enrichment columns (organizational intelligence from external sources)
ALTER TABLE entities ADD COLUMN IF NOT EXISTS website TEXT;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS org_type TEXT;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS org_description TEXT;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS member_count INTEGER;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS is_supernode TEXT;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS holds_elections TEXT;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS decision_makers TEXT;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS enrichment_match_method TEXT;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS enrichment_match_confidence TEXT;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS lat DOUBLE PRECISION;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS lon DOUBLE PRECISION;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS classification_general TEXT;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS classification_specific TEXT;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS registration_date TEXT;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS linkedin_url TEXT;
