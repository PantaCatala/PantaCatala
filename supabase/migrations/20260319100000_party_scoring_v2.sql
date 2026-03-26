-- Party scoring v2: 5 dimensions (professionalització, efecte càrrec, pes institucional, vinculacions, incompletesa)
-- Replaces old 4-dimension model (professionalization, enrichment, influence, opacity)

-- New party_scores columns
ALTER TABLE party_scores ADD COLUMN IF NOT EXISTS idx_pes_institucional NUMERIC(5,2);
ALTER TABLE party_scores ADD COLUMN IF NOT EXISTS idx_vinculacions NUMERIC(5,2);
ALTER TABLE party_scores ADD COLUMN IF NOT EXISTS idx_incompletesa NUMERIC(5,2);

-- Efecte Càrrec v2: percentile jump between legislatures
ALTER TABLE political_efecte_carrec ADD COLUMN IF NOT EXISTS percentil_inicial NUMERIC(5,2);
ALTER TABLE political_efecte_carrec ADD COLUMN IF NOT EXISTS percentil_final NUMERIC(5,2);
ALTER TABLE political_efecte_carrec ADD COLUMN IF NOT EXISTS salt_percentil NUMERIC(5,2);
ALTER TABLE political_efecte_carrec ADD COLUMN IF NOT EXISTS salaris_equivalents NUMERIC(7,2);

-- Data confidence flag for politicians
ALTER TABLE politicians ADD COLUMN IF NOT EXISTS data_confidence TEXT;
