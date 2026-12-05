import { env } from 'node:process'

/**
 * Read server env at runtime via node:process.
 * Avoids Next.js build-time inlining of `process.env.NAME` to an empty string.
 */
export function runtimeEnv(name: string): string {
  return String(env[name] ?? '').trim()
}

const KNOWN_DB_KEYS = [
  'DATABASE_URL',
  'DATABASE_URL_UNPOOLED',
  'POSTGRES_URL',
  'POSTGRES_PRISMA_URL',
  'POSTGRES_URL_NON_POOLING',
  'PGHOST',
  'PGUSER',
  'PGDATABASE',
] as const

/** Presence flags only — never values — for safe 503 diagnostics. */
export function databaseEnvPresence(): Record<string, boolean> {
  const out: Record<string, boolean> = {}
  for (const key of KNOWN_DB_KEYS) {
    out[key] = runtimeEnv(key) !== ''
  }
  for (const key of Object.keys(env)) {
    if (!/^(DATABASE|POSTGRES|PG)/i.test(key)) continue
    if (key in out) continue
    out[key] = runtimeEnv(key) !== ''
  }
  return out
}

/** First non-empty connection URL among platform-known names. */
export function resolveDatabaseUrl(): string {
  for (const key of [
    'DATABASE_URL',
    'POSTGRES_URL',
    'POSTGRES_PRISMA_URL',
    'DATABASE_URL_UNPOOLED',
    'POSTGRES_URL_NON_POOLING',
  ] as const) {
    const value = runtimeEnv(key)
    if (value) return value
  }
  return ''
}

export function resolveUnpooledDatabaseUrl(): string {
  for (const key of ['DATABASE_URL_UNPOOLED', 'POSTGRES_URL_NON_POOLING'] as const) {
    const value = runtimeEnv(key)
    if (value) return value
  }
  return ''
}
