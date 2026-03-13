-- Enable pgvector extension for embedding storage
CREATE EXTENSION IF NOT EXISTS vector;

-- Add embedding column to grants (1024-dim for bge-m3)
ALTER TABLE grants ADD COLUMN IF NOT EXISTS embedding VECTOR(1024);

-- Index for similarity search (use IVFFlat for large tables)
-- NOTE: Run this AFTER populating embeddings, not before
-- CREATE INDEX idx_grants_embedding ON grants USING ivfflat (embedding vector_cosine_ops) WITH (lists = 1000);
