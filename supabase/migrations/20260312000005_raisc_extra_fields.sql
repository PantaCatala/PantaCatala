-- Additional RAISC fields: grant description, budget code, state aid info
ALTER TABLE grants ADD COLUMN IF NOT EXISTS grant_description TEXT;
ALTER TABLE grants ADD COLUMN IF NOT EXISTS budget_code TEXT;
ALTER TABLE grants ADD COLUMN IF NOT EXISTS is_state_aid BOOLEAN DEFAULT false;
ALTER TABLE grants ADD COLUMN IF NOT EXISTS state_aid_mechanism TEXT;
ALTER TABLE grants ADD COLUMN IF NOT EXISTS eu_reference TEXT;
