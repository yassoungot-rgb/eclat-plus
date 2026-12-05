import type { ConnectionConfig } from 'pg'

/** Build a pg connection config that works with hosted Postgres (SSL). */
export function pgConnectionConfig(connectionString: string): ConnectionConfig {
  const url = connectionString.trim()
  const local =
    /localhost|127\.0\.0\.1/i.test(url) ||
    url.includes('sslmode=disable')
  return {
    connectionString: url,
    // Hosted app DBs (Neon/etc.) require TLS; local docker does not.
    ssl: local ? undefined : { rejectUnauthorized: false },
    connectionTimeoutMillis: 15_000,
  }
}
