-- Entity network connections (precomputed by scripts/compute-network.ts)
CREATE TABLE IF NOT EXISTS entity_connections (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  entity_id UUID NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
  related_entity_id UUID NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
  connection_type TEXT NOT NULL,  -- 'shared_person' | 'shared_domain' | 'supernode_cluster'
  detail TEXT NOT NULL,
  strength SMALLINT DEFAULT 1,
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(entity_id, related_entity_id, connection_type, detail)
);

CREATE INDEX IF NOT EXISTS idx_ec_entity ON entity_connections(entity_id);
CREATE INDEX IF NOT EXISTS idx_ec_related ON entity_connections(related_entity_id);
