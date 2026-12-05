-- Force hosted DATABASE_URL reinjection on republish + index for livreur daily situation.
CREATE INDEX IF NOT EXISTS deliveries_carrier_created_at_idx ON deliveries (carrier_id, created_at);
CREATE INDEX IF NOT EXISTS deliveries_carrier_updated_at_idx ON deliveries (carrier_id, updated_at);
CREATE INDEX IF NOT EXISTS deliveries_carrier_delivered_at_idx ON deliveries (carrier_id, delivered_at);
