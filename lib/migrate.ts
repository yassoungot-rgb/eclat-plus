import pg from 'pg'
import { EMBEDDED_MIGRATIONS } from './migrations-data'
import { pgConnectionConfig } from './pg-config'

/**
 * Apply pending SQL migrations at runtime (idempotent).
 * Uses embedded SQL so Next.js hosting does not depend on a migrations/ cwd.
 */
export async function migrateFromEnv(): Promise<void> {
  const url = process.env.DATABASE_URL?.trim() ?? ''
  if (url === '') return
  if (EMBEDDED_MIGRATIONS.length === 0) return

  const connectionString = process.env.DATABASE_URL_UNPOOLED?.trim() || url
  const client = new pg.Client(pgConnectionConfig(connectionString))
  await client.connect()
  try {
    await client.query("set lock_timeout = '60s'")
    await client.query('select pg_advisory_lock(7272741)')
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
    await client.end()
  }
}
