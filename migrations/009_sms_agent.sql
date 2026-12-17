-- Windows SMS Agent: outbound queue + machine sessions (additive).

CREATE TABLE IF NOT EXISTS sms_outbox (
  id TEXT PRIMARY KEY,
  to_phone TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  reserved_at TEXT,
  reserved_by TEXT,
  reservation_expires_at TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  ozeki_message_id TEXT,
  last_error TEXT,
  result_json TEXT,
  dlr_status TEXT,
  dlr_at TEXT,
  client_reference TEXT,
  created_by_id TEXT,
  created_by_name TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  sent_at TEXT
);

CREATE INDEX IF NOT EXISTS sms_outbox_status_created_idx ON sms_outbox (status, created_at);
CREATE INDEX IF NOT EXISTS sms_outbox_reserved_expires_idx ON sms_outbox (reservation_expires_at);
CREATE INDEX IF NOT EXISTS sms_outbox_ozeki_message_idx ON sms_outbox (ozeki_message_id);
CREATE INDEX IF NOT EXISTS sms_outbox_client_reference_idx ON sms_outbox (client_reference);

CREATE TABLE IF NOT EXISTS sms_agent_sessions (
  id TEXT PRIMARY KEY,
  access_token_hash TEXT NOT NULL UNIQUE,
  refresh_token_hash TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL DEFAULT 'windows-sms-agent',
  access_expires_at TEXT NOT NULL,
  refresh_expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_used_at TEXT,
  revoked_at TEXT
);

CREATE INDEX IF NOT EXISTS sms_agent_sessions_access_idx ON sms_agent_sessions (access_token_hash);
CREATE INDEX IF NOT EXISTS sms_agent_sessions_refresh_idx ON sms_agent_sessions (refresh_token_hash);
