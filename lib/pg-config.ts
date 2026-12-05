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
 * Prefer the platform URL as-is (apps-database skill). Optionally retry with
 * sslmode=require — never disable certificate verification.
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
  }

  return configs
}

/** Single-client config used by migrate helpers (first strategy). */
export function pgConnectionConfig(connectionString: string): ConnectionConfig {
  return pgPoolConfigs(connectionString)[0] as ConnectionConfig
}
