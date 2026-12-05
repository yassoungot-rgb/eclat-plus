import pg from 'pg'
import { EMBEDDED_MIGRATIONS } from './migrations-data'
import { pgPoolConfigs } from './pg-config'
import { resolveDatabaseUrl, resolveUnpooledDatabaseUrl } from './runtime-env'

function connectionCandidates(): string[] {
  const pooled = resolveDatabaseUrl()
  const unpooled = resolveUnpooledDatabaseUrl()
  const out: string[] = []
  if (unpooled) out.push(unpooled)
  if (pooled && pooled !== unpooled) out.push(pooled)
  return out
}

async function withClient<T>(fn: (client: pg.Client) => Promise<T>): Promise<T> {
  const urls = connectionCandidates()
  let lastError: unknown
  for (const connectionString of urls) {
    for (const config of pgPoolConfigs(connectionString)) {
      const client = new pg.Client(config)
      try {
        await client.connect()
        try {
          return await fn(client)
        } finally {
          await client.end().catch(() => undefined)
        }
      } catch (error) {
        lastError = error
        await client.end().catch(() => undefined)
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error('migrate: unable to connect')
}

/**
 * Apply pending SQL migrations at runtime (idempotent).
 * Uses embedded SQL so Next.js hosting does not depend on a migrations/ cwd.
 * Tries DATABASE_URL_UNPOOLED first, then DATABASE_URL, across SSL strategies.
 */
export async function migrateFromEnv(): Promise<void> {
  if (connectionCandidates().length === 0) return
  if (EMBEDDED_MIGRATIONS.length === 0) return

  await withClient(async (client) => {
    await client.query("set lock_timeout = '60s'")
    await client.query('select pg_advisory_lock(7272741)')
    try {
      await client.query(
        'create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())',
      )
      const done = new Set(
        (await client.query('select name from schema_migrations')).rows.map((r: { name: string }) => r.name),
      )
      for (const { name, sql } of EMBEDDED_MIGRATIONS.filter((m) => !done.has(m.name))) {
        await client.query('begin')
        try {
          await client.query(sql)
          await client.query('insert into schema_migrations (name) values ($1)', [name])
          await client.query('commit')
          console.log(`migrate(runtime): applied ${name}`)
        } catch (error) {
          await client.query('rollback')
          throw error
        }
      }
    } finally {
      try {
        await client.query('select pg_advisory_unlock(7272741)')
      } catch {
        /* ignore */
      }
    }
  })
}
