import type { ConnectionConfig } from 'pg'

/** Build a pg connection config that works with hosted Postgres (SSL). */
export function pgConnectionConfig(connectionString: string): ConnectionConfig {
  const url = connectionString.trim()
  const local =
    /localhost|127\.0\.0\.1/i.test(url) ||
    url.includes('sslmode=disable')

  // Prefer explicit ssl object for hosted DBs. Avoid conflicting with
  // sslmode=verify-full in the URL by normalizing to require when remote.
  let connection = url
  if (!local) {
    try {
      const parsed = new URL(url)
      const mode = (parsed.searchParams.get('sslmode') || '').toLowerCase()
      if (!mode || mode === 'verify-full' || mode === 'verify-ca') {
        parsed.searchParams.set('sslmode', 'require')
        connection = parsed.toString()
      }
    } catch {
      connection = url
    }
  }

  return {
    connectionString: connection,
    // Hosted app DBs (Neon/etc.) require TLS; local docker does not.
    ssl: local ? undefined : { rejectUnauthorized: false },
    connectionTimeoutMillis: 15_000,
  }
}
