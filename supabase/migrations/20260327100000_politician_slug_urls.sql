-- Add slug column to politicians for SEO-friendly URLs
-- Derived from name_normalized: lowercase + spaces→hyphens

ALTER TABLE politicians ADD COLUMN IF NOT EXISTS slug TEXT;

-- Populate slugs from name_normalized
UPDATE politicians
SET slug = lower(regexp_replace(name_normalized, '\s+', '-', 'g'))
WHERE slug IS NULL;

-- Unique index for fast slug lookups
CREATE UNIQUE INDEX IF NOT EXISTS idx_politicians_slug ON politicians(slug);
