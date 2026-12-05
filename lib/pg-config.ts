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
 * Platform DATABASE_URL may already carry TLS settings; try the plain
 * connectionString first (apps-database skill), then SSL-relaxed variants.
 */
export function pgPoolConfigs(connectionString: string): PoolConfig[] {
  const url = connectionString.trim()
  const local = isLocalUrl(url)
  const configs: PoolConfig[] = [
    // 1) Platform / skill default — let the URL drive SSL.
    { connectionString: url, max: 5, connectionTimeoutMillis: 15_000 },
  ]

  if (!local) {
    const requireUrl = withRequireSslMode(url)
    // 2) Explicit relaxed TLS (common for managed Postgres without CA bundle).
    configs.push({
      connectionString: requireUrl,
      max: 5,
      connectionTimeoutMillis: 15_000,
      ssl: { rejectUnauthorized: false },
    })
    // 3) Same TLS flag without rewriting sslmode in the URL.
    if (requireUrl !== url) {
      configs.push({
        connectionString: url,
        max: 5,
        connectionTimeoutMillis: 15_000,
        ssl: { rejectUnauthorized: false },
      })
    }
  }

  return configs
}

/** Single-client config used by migrate scripts (first successful strategy). */
export function pgConnectionConfig(connectionString: string): ConnectionConfig {
  return pgPoolConfigs(connectionString)[0] as ConnectionConfig
}

export function pgConnectionConfigRelaxed(connectionString: string): ConnectionConfig {
  const all = pgPoolConfigs(connectionString)
  return (all[1] || all[0]) as ConnectionConfig
}
