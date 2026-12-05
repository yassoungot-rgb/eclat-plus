import { PGlite } from '@electric-sql/pglite'
import pg from 'pg'
import { EMBEDDED_MIGRATIONS } from './migrations-data'
import { pgPoolConfigs } from './pg-config'
import { resolveDatabaseUrl, runtimeEnv } from './runtime-env'

/** Local-only escape hatch — never enable on public hosts. */
function allowPglite(): boolean {
  const v = runtimeEnv('ALLOW_PGLITE')
  return v === '1' || v === 'true'
}

/** Read at call time via node:process (avoids Next.js empty inlining). */
export function getDatabaseUrl(): string {
  return resolveDatabaseUrl()
}

export class DbInitError extends Error {
  code: 'DB_URL_MISSING' | 'DB_CONNECT'
  reason: string

  constructor(code: 'DB_URL_MISSING' | 'DB_CONNECT', reason: string, cause?: unknown) {
    super(reason)
    this.name = 'DbInitError'
    this.code = code
    this.reason = reason
    if (cause !== undefined) {
      ;(this as Error & { cause?: unknown }).cause = cause
    }
  }
}

function sanitizePgReason(error: unknown): string {
  if (!error || typeof error !== 'object') return 'unknown'
  const e = error as { code?: string; message?: string }
  if (e.code && /^[A-Z0-9_]+$/i.test(e.code)) return e.code
  const msg = String(e.message || '')
  if (/password authentication failed/i.test(msg)) return 'AUTH_FAILED'
  if (/does not support SSL/i.test(msg)) return 'SSL_UNSUPPORTED'
  if (/SSL/i.test(msg)) return 'SSL_ERROR'
  if (/timeout/i.test(msg)) return 'TIMEOUT'
  if (/ECONNREFUSED/i.test(msg)) return 'ECONNREFUSED'
  if (/ENOTFOUND/i.test(msg)) return 'ENOTFOUND'
  if (/getaddrinfo/i.test(msg)) return 'DNS'
  return 'CONNECT_FAILED'
}

let pool: pg.Pool | undefined
let poolUrl: string | undefined
let local: Promise<PGlite> | undefined
let ready: Promise<void> | undefined

export type SqlFn = <T = Record<string, unknown>>(text: string, params?: unknown[]) => Promise<T[]>

function requireDatabaseUrlOrPglite(): void {
  if (getDatabaseUrl() !== '') return
  if (allowPglite()) return
  throw new DbInitError(
    'DB_URL_MISSING',
    'DATABASE_URL is required. Set ALLOW_PGLITE=1 only for local development without Postgres.',
  )
}

async function openPool(url: string): Promise<pg.Pool> {
  let lastError: unknown
  for (const config of pgPoolConfigs(url)) {
    const candidate = new pg.Pool(config)
    try {
      await candidate.query('select 1')
      return candidate
    } catch (error) {
      lastError = error
      await candidate.end().catch(() => undefined)
    }
  }
  throw new DbInitError('DB_CONNECT', sanitizePgReason(lastError), lastError)
}

async function getPool(): Promise<pg.Pool> {
  const url = getDatabaseUrl()
  if (!url) {
    throw new DbInitError('DB_URL_MISSING', 'DATABASE_URL is required for pooled Postgres access.')
  }
  if (!pool || poolUrl !== url) {
    if (pool) {
      void pool.end().catch(() => undefined)
    }
    pool = await openPool(url)
    poolUrl = url
  }
  return pool
}

async function startLocal(): Promise<PGlite> {
  const db = new PGlite()
  for (const { sql } of EMBEDDED_MIGRATIONS) {
    await db.exec(sql)
  }
  return db
}

export async function ensureDb(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      requireDatabaseUrlOrPglite()
      const url = getDatabaseUrl()
      if (url !== '') {
        await getPool()
        return
      }
      local ??= startLocal().catch((error: unknown) => {
        local = undefined
        throw error
      })
      await local
    })().catch((error: unknown) => {
      ready = undefined
      throw error
    })
  }
  await ready
}

export async function sql<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  await ensureDb()
  requireDatabaseUrlOrPglite()
  if (getDatabaseUrl() !== '') {
    return (await (await getPool()).query(text, params)).rows as T[]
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
  if (getDatabaseUrl() !== '') {
    const client = await (await getPool()).connect()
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
