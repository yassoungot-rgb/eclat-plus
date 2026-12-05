import { readdir, readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import pg from 'pg'

const databaseUrl = process.env.DATABASE_URL?.trim() ?? ''
/** Local-only escape hatch — never enable on public hosts. */
const allowPglite =
  process.env.ALLOW_PGLITE === '1' || process.env.ALLOW_PGLITE === 'true'
let pool: pg.Pool | undefined
let local: Promise<PGlite> | undefined
let ready: Promise<void> | undefined

export type SqlFn = <T = Record<string, unknown>>(text: string, params?: unknown[]) => Promise<T[]>

function requireDatabaseUrlOrPglite(): void {
  if (databaseUrl !== '') return
  if (allowPglite) return
  throw new Error(
    'DATABASE_URL is required. Set ALLOW_PGLITE=1 only for local development without Postgres.',
  )
}

async function startLocal(): Promise<PGlite> {
  const db = new PGlite()
  const files = (await readdir('migrations').catch(() => []))
    .filter((f) => f.endsWith('.sql'))
    .sort()
  for (const file of files) {
    await db.exec(await readFile(`migrations/${file}`, 'utf8'))
  }
  return db
}

export async function ensureDb(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      requireDatabaseUrlOrPglite()
      if (databaseUrl !== '') {
        pool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 })
        return
      }
      local ??= startLocal().catch((error: unknown) => {
        local = undefined
        throw error
      })
      await local
    })()
  }
  await ready
}

export async function sql<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  await ensureDb()
  requireDatabaseUrlOrPglite()
  if (databaseUrl !== '') {
    pool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 })
    return (await pool.query(text, params)).rows as T[]
  }
  local ??= startLocal().catch((error: unknown) => {
    local = undefined
    throw error
  })
  return (await (await local).query<T>(text, params)).rows
}

export async function sqlOne<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T | undefined> {
  const rows = await sql<T>(text, params)
  return rows[0]
}

export async function withTransaction<T>(fn: (q: SqlFn) => Promise<T>): Promise<T> {
  await ensureDb()
  requireDatabaseUrlOrPglite()
  if (databaseUrl !== '') {
    pool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 })
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const q: SqlFn = async <R = Record<string, unknown>>(text: string, params: unknown[] = []) =>
        (await client.query(text, params)).rows as R[]
      const result = await fn(q)
      await client.query('COMMIT')
      return result
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    } finally {
      client.release()
    }
  }

  local ??= startLocal().catch((error: unknown) => {
    local = undefined
    throw error
  })
  const db = await local
  return db.transaction(async (tx) => {
    const q: SqlFn = async <R = Record<string, unknown>>(text: string, params: unknown[] = []) =>
      (await tx.query<R>(text, params)).rows
    return fn(q)
  })
}
