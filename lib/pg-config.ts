import type { ConnectionConfig, PoolConfig } from 'pg'

function isLocalUrl(url: string): boolean {
  return /localhost|127\.0\.0\.1/i.test(url) || url.includes('sslmode=disable')
}

function withRequireSslMode(url: string): string {
  try {
    const parsed = new URL(url)
    const mode = (parsed.searchParams.get('sslmode') || '').toLowerCase()
    if (!mode || mode === 'verify-full' || mode === 'verify-ca') {
      parsed.searchParams.set('sslmode', 'require')
      return parsed.toString()
    }
  } catch {
    /* keep original */
  }
  return url
}

/**
 * Connection strategies for hosted app Postgres.
 * Try verifying TLS first (platform URL, then sslmode=require).
 * Last resort: relax certificate verification — required today for the
 * Grok Build managed Postgres endpoint, which does not present a public CA chain.
 */
export function pgPoolConfigs(connectionString: string): PoolConfig[] {
  const url = connectionString.trim()
  const local = isLocalUrl(url)
  const configs: PoolConfig[] = [
    { connectionString: url, max: 5, connectionTimeoutMillis: 15_000 },
  ]

  if (!local) {
    const requireUrl = withRequireSslMode(url)
    if (requireUrl !== url) {
      configs.push({
        connectionString: requireUrl,
        max: 5,
        connectionTimeoutMillis: 15_000,
      })
    }
    // Hosted app DB last resort — only used if verifying strategies fail.
    configs.push({
      connectionString: requireUrl,
      max: 5,
      connectionTimeoutMillis: 15_000,
      ssl: { rejectUnauthorized: false },
    })
  }

  return configs
}

/** Single-client config used by migrate helpers (first strategy). */
export function pgConnectionConfig(connectionString: string): ConnectionConfig {
  return pgPoolConfigs(connectionString)[0] as ConnectionConfig
}
