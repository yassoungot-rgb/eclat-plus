import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { sql, sqlOne, withTransaction } from './db'
import { runtimeEnv } from './runtime-env'

type AuthUser = {
  id: string
  name: string
  username: string
  role: string
  livreurId?: string | null
}

type Respond = (status: number, body: unknown) => Response

const ACCESS_TTL_MS = 1000 * 60 * 60 * 6 // 6h
const REFRESH_TTL_MS = 1000 * 60 * 60 * 24 * 30 // 30d
const RESERVATION_TTL_MS = 1000 * 60 * 2 // 2 min
const DEFAULT_PENDING_LIMIT = 20
const MAX_PENDING_LIMIT = 100

function now() {
  return new Date().toISOString()
}

function newId(prefix: string) {
  return `${prefix}_${randomBytes(6).toString('hex')}`
}

function sha256Hex(value: string) {
  return createHash('sha256').update(value, 'utf8').digest('hex')
}

function safeEqualHex(a: string, b: string) {
  try {
    const ba = Buffer.from(a, 'utf8')
    const bb = Buffer.from(b, 'utf8')
    if (ba.length !== bb.length) return false
    return timingSafeEqual(ba, bb)
  } catch {
    return false
  }
}

function bootstrapSecret(): string {
  return (runtimeEnv('SMS_AGENT_BOOTSTRAP_SECRET') || '').trim()
}

function mapOutbox(r: Record<string, unknown>) {
  return {
    id: r.id,
    to: r.to_phone,
    body: r.body,
    status: r.status,
    attempts: Number(r.attempts || 0),
    maxAttempts: Number(r.max_attempts || 5),
    ozekiMessageId: r.ozeki_message_id || undefined,
    lastError: r.last_error || undefined,
    dlrStatus: r.dlr_status || undefined,
    dlrAt: r.dlr_at || undefined,
    clientReference: r.client_reference || undefined,
    reservedAt: r.reserved_at || undefined,
    reservedBy: r.reserved_by || undefined,
    reservationExpiresAt: r.reservation_expires_at || undefined,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    sentAt: r.sent_at || undefined,
  }
}

async function releaseExpiredReservations() {
  const t = now()
  await sql(
    `UPDATE sms_outbox
     SET status = 'pending',
         reserved_at = NULL,
         reserved_by = NULL,
         reservation_expires_at = NULL,
         updated_at = $1
     WHERE status = 'reserved'
       AND reservation_expires_at IS NOT NULL
       AND reservation_expires_at < $1`,
    [t],
  )
}

async function getAgentSessionByAccess(authHeader: string | null | undefined) {
  if (!authHeader) return null
  const raw = authHeader.replace(/^Bearer\s+/i, '').trim()
  if (!raw) return null
  const hash = sha256Hex(raw)
  const row = await sqlOne<{
    id: string
    label: string
    access_expires_at: string
    revoked_at: string | null
  }>(
    `SELECT id, label, access_expires_at, revoked_at
     FROM sms_agent_sessions
     WHERE access_token_hash = $1`,
    [hash],
  )
  if (!row || row.revoked_at) return null
  if (new Date(row.access_expires_at).getTime() < Date.now()) return null
  await sql('UPDATE sms_agent_sessions SET last_used_at = $1 WHERE id = $2', [now(), row.id])
  return { id: row.id, label: row.label, accessToken: raw }
}

function canEnqueue(user: AuthUser | null) {
  return !!user && (user.role === 'superadmin' || user.role === 'admin')
}

export async function handleSmsAgentRequest(opts: {
  method: string
  pathname: string
  request: Request
  respond: Respond
  readJsonBody: (request: Request) => Promise<unknown>
  getUserByToken: (token: string | undefined | null) => Promise<AuthUser | null>
}): Promise<Response | null> {
  const { method, pathname, request, respond, readJsonBody, getUserByToken } = opts
  if (!pathname.startsWith('/api/sms-agent')) return null

  const authHeader = request.headers.get('authorization')

  // ——— Public machine auth ———
  if (method === 'POST' && pathname === '/api/sms-agent/auth/token') {
    const secret = bootstrapSecret()
    if (!secret) {
      return respond(503, { error: 'SMS agent bootstrap non configuré (SMS_AGENT_BOOTSTRAP_SECRET).' })
    }
    const body = (await readJsonBody(request)) as Record<string, unknown>
    const provided = String(body?.bootstrapSecret || body?.secret || '')
    if (!provided || !safeEqualHex(sha256Hex(provided), sha256Hex(secret))) {
      // Compare hashed forms to keep timing closer; reject on mismatch.
      return respond(401, { error: 'Secret agent invalide.' })
    }
    const label = String(body?.label || 'windows-sms-agent').trim().slice(0, 80) || 'windows-sms-agent'
    const accessToken = randomBytes(32).toString('hex')
    const refreshToken = randomBytes(32).toString('hex')
    const t = now()
    const accessExpires = new Date(Date.now() + ACCESS_TTL_MS).toISOString()
    const refreshExpires = new Date(Date.now() + REFRESH_TTL_MS).toISOString()
    const id = newId('smsag')
    await sql(
      `INSERT INTO sms_agent_sessions (
         id, access_token_hash, refresh_token_hash, label,
         access_expires_at, refresh_expires_at, created_at, last_used_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$7)`,
      [id, sha256Hex(accessToken), sha256Hex(refreshToken), label, accessExpires, refreshExpires, t],
    )
    return respond(200, {
      accessToken,
      refreshToken,
      tokenType: 'Bearer',
      expiresAt: accessExpires,
      refreshExpiresAt: refreshExpires,
      sessionId: id,
    })
  }

  if (method === 'POST' && pathname === '/api/sms-agent/auth/refresh') {
    const body = (await readJsonBody(request)) as Record<string, unknown>
    const refreshToken = String(body?.refreshToken || '').trim()
    if (!refreshToken) return respond(400, { error: 'refreshToken requis.' })
    const hash = sha256Hex(refreshToken)
    const row = await sqlOne<{
      id: string
      refresh_expires_at: string
      revoked_at: string | null
      label: string
    }>(
      `SELECT id, refresh_expires_at, revoked_at, label
       FROM sms_agent_sessions WHERE refresh_token_hash = $1`,
      [hash],
    )
    if (!row || row.revoked_at) return respond(401, { error: 'Refresh token invalide.' })
    if (new Date(row.refresh_expires_at).getTime() < Date.now()) {
      return respond(401, { error: 'Refresh token expiré.' })
    }
    const accessToken = randomBytes(32).toString('hex')
    const newRefresh = randomBytes(32).toString('hex')
    const t = now()
    const accessExpires = new Date(Date.now() + ACCESS_TTL_MS).toISOString()
    const refreshExpires = new Date(Date.now() + REFRESH_TTL_MS).toISOString()
    await sql(
      `UPDATE sms_agent_sessions
       SET access_token_hash = $1,
           refresh_token_hash = $2,
           access_expires_at = $3,
           refresh_expires_at = $4,
           last_used_at = $5
       WHERE id = $6`,
      [sha256Hex(accessToken), sha256Hex(newRefresh), accessExpires, refreshExpires, t, row.id],
    )
    return respond(200, {
      accessToken,
      refreshToken: newRefresh,
      tokenType: 'Bearer',
      expiresAt: accessExpires,
      refreshExpiresAt: refreshExpires,
      sessionId: row.id,
    })
  }

  // ——— Admin enqueue via user session ———
  if (method === 'POST' && pathname === '/api/sms-agent/enqueue') {
    const user = await getUserByToken(authHeader)
    if (!canEnqueue(user)) {
      return respond(403, { error: 'Réservé aux administrateurs.' })
    }
    const body = (await readJsonBody(request)) as Record<string, unknown>
    const to = String(body?.to || body?.toPhone || '').trim()
    const messageBody = String(body?.body || body?.content || body?.message || '')
    const clientReference = body?.clientReference != null ? String(body.clientReference).trim() : undefined
    const maxAttempts = Math.min(20, Math.max(1, Number(body?.maxAttempts || 5) || 5))
    if (!to || !messageBody.trim()) {
      return respond(400, { error: 'Champs to et body requis.' })
    }
    if (clientReference) {
      const existing = await sqlOne<Record<string, unknown>>(
        `SELECT * FROM sms_outbox WHERE client_reference = $1 LIMIT 1`,
        [clientReference],
      )
      if (existing) {
        return respond(200, { duplicated: true, message: mapOutbox(existing) })
      }
    }
    const t = now()
    const id = newId('sms')
    await sql(
      `INSERT INTO sms_outbox (
         id, to_phone, body, status, attempts, max_attempts, client_reference,
         created_by_id, created_by_name, created_at, updated_at
       ) VALUES ($1,$2,$3,'pending',0,$4,$5,$6,$7,$8,$8)`,
      [id, to, messageBody, maxAttempts, clientReference || null, user!.id, user!.name, t],
    )
    const row = await sqlOne<Record<string, unknown>>('SELECT * FROM sms_outbox WHERE id = $1', [id])
    return respond(201, { message: mapOutbox(row || { id, to_phone: to, body: messageBody, status: 'pending', created_at: t, updated_at: t }) })
  }

  // ——— Agent-authenticated routes ———
  const agent = await getAgentSessionByAccess(authHeader)
  if (!agent) {
    return respond(401, { error: 'Agent non authentifié.' })
  }

  await releaseExpiredReservations()

  if (method === 'GET' && pathname === '/api/sms-agent/health') {
    const counts = await sqlOne<{ pending: string | number; reserved: string | number; sent: string | number; failed: string | number }>(
      `SELECT
         COUNT(*) FILTER (WHERE status = 'pending')::int AS pending,
         COUNT(*) FILTER (WHERE status = 'reserved')::int AS reserved,
         COUNT(*) FILTER (WHERE status = 'sent')::int AS sent,
         COUNT(*) FILTER (WHERE status = 'failed')::int AS failed
       FROM sms_outbox`,
    )
    return respond(200, {
      ok: true,
      service: 'eclat-plus-sms-agent',
      agentSessionId: agent.id,
      agentLabel: agent.label,
      queue: {
        pending: Number(counts?.pending || 0),
        reserved: Number(counts?.reserved || 0),
        sent: Number(counts?.sent || 0),
        failed: Number(counts?.failed || 0),
      },
    })
  }

  if (method === 'GET' && pathname === '/api/sms-agent/pending') {
    const url = new URL(request.url)
    const limitRaw = Number(url.searchParams.get('limit') || DEFAULT_PENDING_LIMIT)
    const limit = Math.min(MAX_PENDING_LIMIT, Math.max(1, Number.isFinite(limitRaw) ? limitRaw : DEFAULT_PENDING_LIMIT))
    const rows = await sql<Record<string, unknown>>(
      `SELECT * FROM sms_outbox
       WHERE status = 'pending'
         AND attempts < max_attempts
       ORDER BY created_at ASC
       LIMIT $1`,
      [limit],
    )
    return respond(200, { messages: rows.map(mapOutbox) })
  }

  if (method === 'POST' && pathname === '/api/sms-agent/reserve') {
    const body = (await readJsonBody(request)) as Record<string, unknown>
    const ids = Array.isArray(body?.ids)
      ? body.ids.map((x) => String(x)).filter(Boolean)
      : body?.id
        ? [String(body.id)]
        : []
    if (!ids.length) return respond(400, { error: 'ids requis.' })
    const ttlMs = Math.min(15 * 60 * 1000, Math.max(30_000, Number(body?.ttlMs || RESERVATION_TTL_MS) || RESERVATION_TTL_MS))
    const reserved: ReturnType<typeof mapOutbox>[] = []
    const skipped: string[] = []
    const expires = new Date(Date.now() + ttlMs).toISOString()
    const t = now()

    await withTransaction(async (q) => {
      for (const id of ids) {
        const updated = await q<Record<string, unknown>>(
          `UPDATE sms_outbox
           SET status = 'reserved',
               reserved_at = $1,
               reserved_by = $2,
               reservation_expires_at = $3,
               updated_at = $1,
               attempts = attempts + 1
           WHERE id = $4
             AND (
               status = 'pending'
               OR (status = 'reserved' AND reservation_expires_at IS NOT NULL AND reservation_expires_at < $1)
             )
             AND attempts < max_attempts
           RETURNING *`,
          [t, agent.id, expires, id],
        )
        if (updated[0]) reserved.push(mapOutbox(updated[0]))
        else skipped.push(id)
      }
    })

    return respond(200, { reserved, skipped, reservationExpiresAt: expires })
  }

  if (method === 'POST' && pathname === '/api/sms-agent/report') {
    const body = (await readJsonBody(request)) as Record<string, unknown>
    const id = String(body?.id || '').trim()
    if (!id) return respond(400, { error: 'id requis.' })
    const success = Boolean(body?.success)
    const ozekiMessageId = body?.ozekiMessageId != null ? String(body.ozekiMessageId) : null
    const errorMessage = body?.error != null ? String(body.error).slice(0, 2000) : null
    const resultPayload = body?.ozekiResponse != null ? body.ozekiResponse : body?.result != null ? body.result : null
    const resultJson = resultPayload != null ? JSON.stringify(resultPayload).slice(0, 8000) : null
    const t = now()

    const current = await sqlOne<Record<string, unknown>>('SELECT * FROM sms_outbox WHERE id = $1', [id])
    if (!current) return respond(404, { error: 'Message introuvable.' })
    if (String(current.status) === 'sent') {
      return respond(200, { duplicated: true, message: mapOutbox(current) })
    }

    if (success) {
      await sql(
        `UPDATE sms_outbox
         SET status = 'sent',
             ozeki_message_id = COALESCE($1, ozeki_message_id),
             result_json = COALESCE($2, result_json),
             last_error = NULL,
             reserved_at = NULL,
             reserved_by = NULL,
             reservation_expires_at = NULL,
             sent_at = $3,
             updated_at = $3
         WHERE id = $4`,
        [ozekiMessageId, resultJson, t, id],
      )
    } else {
      const attempts = Number(current.attempts || 0)
      const maxAttempts = Number(current.max_attempts || 5)
      const nextStatus = attempts >= maxAttempts ? 'failed' : 'pending'
      await sql(
        `UPDATE sms_outbox
         SET status = $1,
             last_error = $2,
             result_json = COALESCE($3, result_json),
             ozeki_message_id = COALESCE($4, ozeki_message_id),
             reserved_at = NULL,
             reserved_by = NULL,
             reservation_expires_at = NULL,
             updated_at = $5
         WHERE id = $6`,
        [nextStatus, errorMessage, resultJson, ozekiMessageId, t, id],
      )
    }

    const row = await sqlOne<Record<string, unknown>>('SELECT * FROM sms_outbox WHERE id = $1', [id])
    return respond(200, { message: mapOutbox(row || current) })
  }

  if (method === 'POST' && pathname === '/api/sms-agent/dlr') {
    const body = (await readJsonBody(request)) as Record<string, unknown>
    const ozekiMessageId = body?.ozekiMessageId != null ? String(body.ozekiMessageId).trim() : ''
    const id = body?.id != null ? String(body.id).trim() : ''
    const dlrStatus = String(body?.status || body?.dlrStatus || '').trim()
    if (!dlrStatus) return respond(400, { error: 'status requis.' })
    if (!ozekiMessageId && !id) return respond(400, { error: 'id ou ozekiMessageId requis.' })

    const t = now()
    let row: Record<string, unknown> | null = null
    if (id) {
      row = (await sqlOne<Record<string, unknown>>('SELECT * FROM sms_outbox WHERE id = $1', [id])) || null
    }
    if (!row && ozekiMessageId) {
      row =
        (await sqlOne<Record<string, unknown>>('SELECT * FROM sms_outbox WHERE ozeki_message_id = $1', [
          ozekiMessageId,
        ])) || null
    }
    if (!row) return respond(404, { error: 'Message introuvable.' })

    await sql(
      `UPDATE sms_outbox
       SET dlr_status = $1,
           dlr_at = $2,
           ozeki_message_id = COALESCE($3, ozeki_message_id),
           updated_at = $2
       WHERE id = $4`,
      [dlrStatus.slice(0, 120), t, ozekiMessageId || null, row.id],
    )
    const updated = await sqlOne<Record<string, unknown>>('SELECT * FROM sms_outbox WHERE id = $1', [row.id])
    return respond(200, { message: mapOutbox(updated || row) })
  }

  return respond(404, { error: 'Not found.' })
}
