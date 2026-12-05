-- Additive no-op-ish index touch to force hosted DATABASE_URL reinjection on republish.
CREATE INDEX IF NOT EXISTS sales_status_created_at_idx ON sales (status, created_at);
CREATE INDEX IF NOT EXISTS deliveries_status_updated_at_idx ON deliveries (status, updated_at);
