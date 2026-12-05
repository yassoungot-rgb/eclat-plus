import { readdir, readFile } from 'node:fs/promises'
import pg from 'pg'

function pgConnectionConfig(connectionString) {
  const url = connectionString.trim()
  const local = /localhost|127\.0\.0\.1/i.test(url) || url.includes('sslmode=disable')
  return {
    connectionString: url,
    ssl: local ? undefined : { rejectUnauthorized: false },
    connectionTimeoutMillis: 15_000,
  }
}

const url = process.env.DATABASE_URL?.trim() ?? ''
const files = (await readdir('migrations').catch(() => [])).filter((f) => f.endsWith('.sql')).sort()
if (url === '' || files.length === 0) {
  console.log('migrate: nothing to do')
  process.exit(0)
}
const client = new pg.Client(
  pgConnectionConfig(process.env.DATABASE_URL_UNPOOLED?.trim() || url),
)
await client.connect()
try {
  await client.query("set lock_timeout = '60s'")
  await client.query('select pg_advisory_lock(7272741)')
  await client.query(
    'create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())',
  )
  const done = new Set((await client.query('select name from schema_migrations')).rows.map((r) => r.name))
  for (const file of files.filter((f) => !done.has(f))) {
    await client.query('begin')
    try {
      await client.query(await readFile(`migrations/${file}`, 'utf8'))
      await client.query('insert into schema_migrations (name) values ($1)', [file])
      await client.query('commit')
      console.log(`migrate: applied ${file}`)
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
