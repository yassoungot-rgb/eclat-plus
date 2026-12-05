import { readdir, readFile } from 'node:fs/promises'
import pg from 'pg'

function isLocalUrl(url) {
  return /localhost|127\.0\.0\.1/i.test(url) || url.includes('sslmode=disable')
}

function withRequireSslMode(url) {
  try {
    const parsed = new URL(url)
    const mode = (parsed.searchParams.get('sslmode') || '').toLowerCase()
    if (!mode || mode === 'verify-full' || mode === 'verify-ca') {
      parsed.searchParams.set('sslmode', 'require')
      return parsed.toString()
    }
  } catch {
    /* keep */
  }
  return url
}

function pgPoolConfigs(connectionString) {
  const url = connectionString.trim()
  const local = isLocalUrl(url)
  const configs = [{ connectionString: url, connectionTimeoutMillis: 15_000 }]
  if (!local) {
    const requireUrl = withRequireSslMode(url)
    configs.push({
      connectionString: requireUrl,
      connectionTimeoutMillis: 15_000,
      ssl: { rejectUnauthorized: false },
    })
    if (requireUrl !== url) {
      configs.push({
        connectionString: url,
        connectionTimeoutMillis: 15_000,
        ssl: { rejectUnauthorized: false },
      })
    }
  }
  return configs
}

function connectionCandidates() {
  const pooled = (process.env.DATABASE_URL ?? '').trim()
  const unpooled = (process.env.DATABASE_URL_UNPOOLED ?? '').trim()
  const out = []
  if (unpooled) out.push(unpooled)
  if (pooled && pooled !== unpooled) out.push(pooled)
  return out
}

const urls = connectionCandidates()
const files = (await readdir('migrations').catch(() => [])).filter((f) => f.endsWith('.sql')).sort()
if (urls.length === 0 || files.length === 0) {
  console.log('migrate: nothing to do')
  process.exit(0)
}

let lastError
let applied = false
outer: for (const connectionString of urls) {
  for (const config of pgPoolConfigs(connectionString)) {
    const client = new pg.Client(config)
    try {
      await client.connect()
      try {
        await client.query("set lock_timeout = '60s'")
        await client.query('select pg_advisory_lock(7272741)')
        try {
          await client.query(
            'create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())',
          )
          const done = new Set(
            (await client.query('select name from schema_migrations')).rows.map((r) => r.name),
          )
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
          applied = true
        } finally {
          try {
            await client.query('select pg_advisory_unlock(7272741)')
          } catch {
            /* ignore */
          }
        }
      } finally {
        await client.end().catch(() => undefined)
      }
      break outer
    } catch (error) {
      lastError = error
      await client.end().catch(() => undefined)
    }
  }
}
if (!applied) {
  console.error('migrate: failed', lastError)
  process.exit(1)
}
