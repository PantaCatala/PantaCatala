-- Migration: Add decision-maker enrichment tracking and personnel cost fields
-- These columns track the source and freshness of decision_makers data,
-- plus structured personnel cost information from public sources.

ALTER TABLE entities ADD COLUMN IF NOT EXISTS decision_makers_source TEXT;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS decision_makers_updated_at TIMESTAMPTZ;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS personnel_cost_pct NUMERIC(5,2);
ALTER TABLE entities ADD COLUMN IF NOT EXISTS personnel_cost_source TEXT;
ALTER TABLE entities ADD COLUMN IF NOT EXISTS personnel_cost_year SMALLINT;

COMMENT ON COLUMN entities.decision_makers_source IS 'Source of decision_makers data: registre_entitats | retribucions | sector_public | org_database | serper_llm';
COMMENT ON COLUMN entities.decision_makers_updated_at IS 'When decision_makers was last updated';
COMMENT ON COLUMN entities.personnel_cost_pct IS 'Personnel cost as % of total budget (0.00-100.00)';
COMMENT ON COLUMN entities.personnel_cost_source IS 'URL or document reference for personnel cost data';
COMMENT ON COLUMN entities.personnel_cost_year IS 'Fiscal year of personnel cost data';
