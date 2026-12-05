ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS created_by_id TEXT;
CREATE INDEX IF NOT EXISTS deliveries_created_by_idx ON deliveries (created_by_id);
