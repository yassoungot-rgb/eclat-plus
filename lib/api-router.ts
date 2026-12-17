import { createHash, randomBytes } from 'node:crypto'
import { bootstrapAdminFromEnv } from './bootstrap'
import { DbInitError, ensureDb, sql, sqlOne, withTransaction, type SqlFn } from './db'
import { migrateFromEnv } from './migrate'
import { hashPassword, validatePasswordPolicy, verifyPassword } from './passwords'
import { runtimeEnv } from './runtime-env'
import { applyRoleModeModules, canToggleRoleModule } from './role-modes'
import { scrubPlaintextPasswords, seedIfEmpty } from './seed'
import { handleFinanceRequest } from './finance-router'
import { handleSmsAgentRequest } from './sms-agent-router'
import { computeLivreurSituationDuJour, todayKey } from './livreur-situation'

const TOKEN_TTL_MS = 1000 * 60 * 60 * 12 // 12h
const LOGIN_WINDOW_MS = 15 * 60 * 1000
const LOGIN_MAX = 20
/** Stricter throttle for public self-signup (resource exhaustion). */
const REGISTER_WINDOW_MS = 60 * 60 * 1000
const REGISTER_MAX = 5
/** Throttle public forgot-password requests. */
const FORGOT_WINDOW_MS = 60 * 60 * 1000
const FORGOT_MAX = 5
const PASSWORD_RESET_TTL_MS = 24 * 60 * 60 * 1000
/** Throttle authenticated state-changing API calls (resource exhaustion). */
const WRITE_WINDOW_MS = 15 * 60 * 1000
const WRITE_MAX = 120

const DEFAULT_CORS_ORIGINS = [
  'http://127.0.0.1:5173',
  'http://localhost:5173',
  'capacitor://localhost',
  'https://localhost',
  'http://localhost',
  'ionic://localhost',
]

function configuredCorsOrigins(): string[] {
  const raw = runtimeEnv('CORS_ORIGINS')
  return (raw || DEFAULT_CORS_ORIGINS.join(','))
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
}

/** Allowlist + same-host Origin (published SPA → its own API). */
function isAllowedCorsOrigin(origin: string | null, requestUrl: string): boolean {
  if (!origin) return false
  if (configuredCorsOrigins().includes(origin)) return true
  try {
    return new URL(origin).host === new URL(requestUrl).host
  } catch {
    return false
  }
}

type AuthUser = {
  id: string
  name: string
  username: string
  role: string
  livreurId?: string | null
}

let dbReady: Promise<void> | undefined
let lastDbInitCode: 'DB_URL_MISSING' | 'DB_CONNECT' | 'DB_MIGRATE' | 'DB_READY' | undefined
let lastDbInitReason: string | undefined

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

async function initDbOnce() {
  if (!dbReady) {
    dbReady = (async () => {
      try {
        await ensureDb()
      } catch (error) {
        if (error instanceof DbInitError) {
          lastDbInitCode = error.code
          lastDbInitReason = error.reason
        } else {
          lastDbInitCode = 'DB_CONNECT'
          lastDbInitReason = errorMessage(error)
        }
        throw error
      }
      try {
        // Ensure schema exists even if build-time migrate did not run against this DB.
        await migrateFromEnv()
      } catch (error) {
        lastDbInitCode = 'DB_MIGRATE'
        lastDbInitReason = errorMessage(error)
        throw error
      }
      // Seed / scrub / bootstrap must not take the API down if secrets or data conflict.
      try {
        await seedIfEmpty()
      } catch (error) {
        console.error('ECLAT PLUS: seed failed', error)
      }
      try {
        await scrubPlaintextPasswords()
      } catch (error) {
        console.error('ECLAT PLUS: password scrub failed', error)
      }
      try {
        await bootstrapAdminFromEnv()
      } catch (error) {
        console.error('ECLAT PLUS: admin bootstrap failed', error)
      }
      lastDbInitCode = 'DB_READY'
      lastDbInitReason = undefined
    })().catch((error: unknown) => {
      dbReady = undefined
      console.error(
        'ECLAT PLUS: DB init failed',
        lastDbInitCode || 'DB_CONNECT',
        lastDbInitReason || errorMessage(error),
      )
      throw error
    })
  }
  await dbReady
}

function json(status: number, body: unknown, extraHeaders?: HeadersInit): Response {
  const headers = new Headers(extraHeaders)
  if (!headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json; charset=utf-8')
  }
  return new Response(JSON.stringify(body), { status, headers })
}

function securityHeaders(headers: Headers, origin: string | null, requestUrl: string) {
  headers.set('X-Content-Type-Options', 'nosniff')
  headers.set('X-Frame-Options', 'DENY')
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
  headers.set('Cross-Origin-Opener-Policy', 'same-origin')
  headers.set('Cross-Origin-Resource-Policy', 'cross-origin')
  if (runtimeEnv('NODE_ENV') === 'production') {
    headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
  }
  // Lighter CSP for API JSON responses
  headers.set(
    'Content-Security-Policy',
    "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
  )
  if (origin && isAllowedCorsOrigin(origin, requestUrl)) {
    headers.set('Access-Control-Allow-Origin', origin)
    headers.set('Access-Control-Allow-Credentials', 'true')
    headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type')
    headers.set('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS')
    headers.set('Vary', 'Origin')
  }
}

function now() {
  return new Date().toISOString()
}

function newId(prefix: string) {
  return `${prefix}_${randomBytes(5).toString('hex')}`
}

function trackingCode() {
  return `EP-${randomBytes(3).toString('hex').toUpperCase()}`
}

function formatSaleNumber(n: number) {
  return `ECLAT-${String(n).padStart(6, '0')}`
}

/** Prefer platform / rightmost proxy hop — leftmost X-Forwarded-For is client-spoofable. */
function clientKey(request: Request) {
  const vercel = request.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim()
  if (vercel) return `ip:${vercel}`
  const realIp = request.headers.get('x-real-ip')?.trim()
  if (realIp) return `ip:${realIp}`
  const forwarded = request.headers.get('x-forwarded-for')
  if (forwarded) {
    const parts = forwarded
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    if (parts.length) return `ip:${parts[parts.length - 1]}`
  }
  // No shared ip:unknown bucket — shard by coarse client fingerprint when proxies omit IP.
  const ua = request.headers.get('user-agent') || ''
  const al = request.headers.get('accept-language') || ''
  const fingerprint = createHash('sha256').update(`${ua}\n${al}`).digest('hex').slice(0, 16)
  return `ip:anon:${fingerprint}`
}

async function bumpAttempt(
  key: string,
  nowMs: number,
  windowMs: number,
  max: number,
): Promise<boolean> {
  const row = await sqlOne<{ key: string; count: number; reset_at: string | number }>(
    'SELECT key, count, reset_at FROM login_attempts WHERE key = $1',
    [key],
  )
  const resetAt = row ? Number(row.reset_at) : 0
  if (!row || resetAt < nowMs) {
    await sql(
      `INSERT INTO login_attempts (key, count, reset_at) VALUES ($1, $2, $3)
       ON CONFLICT (key) DO UPDATE SET count = EXCLUDED.count, reset_at = EXCLUDED.reset_at`,
      [key, 1, nowMs + windowMs],
    )
    return true
  }
  const nextCount = Number(row.count) + 1
  await sql('UPDATE login_attempts SET count = $1 WHERE key = $2', [nextCount, key])
  return nextCount <= max
}

/** Throttle by trusted IP and by username so spoofed XFF cannot reset the counter. */
async function rateLimitLogin(request: Request, username: string): Promise<Response | null> {
  const nowMs = Date.now()
  const keys = [clientKey(request), `user:${username || '_'}`]
  for (const key of keys) {
    const ok = await bumpAttempt(key, nowMs, LOGIN_WINDOW_MS, LOGIN_MAX)
    if (!ok) return json(429, { error: 'Trop de tentatives. Réessayez plus tard.' })
  }
  return null
}

/** Stricter IP + username throttle for public registration. */
async function rateLimitRegister(request: Request, username: string): Promise<Response | null> {
  const nowMs = Date.now()
  const keys = [`register:${clientKey(request)}`, `register:user:${username || '_'}`]
  for (const key of keys) {
    const ok = await bumpAttempt(key, nowMs, REGISTER_WINDOW_MS, REGISTER_MAX)
    if (!ok) return json(429, { error: 'Trop de demandes. Réessayez plus tard.' })
  }
  return null
}

/** IP + username throttle for forgot-password. */
async function rateLimitForgot(request: Request, username: string): Promise<Response | null> {
  const nowMs = Date.now()
  const keys = [`forgot:${clientKey(request)}`, `forgot:user:${username || '_'}`]
  for (const key of keys) {
    const ok = await bumpAttempt(key, nowMs, FORGOT_WINDOW_MS, FORGOT_MAX)
    if (!ok) return json(429, { error: 'Trop de demandes. Réessayez plus tard.' })
  }
  return null
}

/** Per-user + IP throttle for authenticated writes. */
async function rateLimitWrite(request: Request, userId: string): Promise<Response | null> {
  const nowMs = Date.now()
  const keys = [`write:user:${userId}`, `write:${clientKey(request)}`]
  for (const key of keys) {
    const ok = await bumpAttempt(key, nowMs, WRITE_WINDOW_MS, WRITE_MAX)
    if (!ok) return json(429, { error: 'Trop de modifications. Réessayez plus tard.' })
  }
  return null
}

const REGISTER_PENDING_MESSAGE =
  'Demande enregistrée. Un gérant ou Super Admin doit activer votre compte avant la connexion.'

const FORGOT_PENDING_MESSAGE =
  'Si un compte existe pour cet identifiant, la demande a été enregistrée. Un gérant doit la valider avant la connexion avec le nouveau mot de passe.'

async function nextSaleSequence(q: SqlFn = sql) {
  const rows = await q<{ value: string }>('SELECT value FROM meta WHERE key = $1', ['sale_sequence'])
  const row = rows[0]
  const current = Math.max(1, Number(row?.value || 1))
  await q(
    `INSERT INTO meta (key, value) VALUES ($1, $2)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    ['sale_sequence', String(current + 1)],
  )
  return current
}

async function getUserByToken(token: string | undefined | null): Promise<AuthUser | null> {
  if (!token) return null
  const raw = token.replace(/^Bearer\s+/i, '')
  const session = await sqlOne<{
    expires_at: string
    id: string
    name: string
    username: string
    role: string
    livreur_id: string | null
    active: number
  }>(
    `SELECT s.token, s.expires_at, u.id, u.name, u.username, u.role, u.livreur_id, u.active
     FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = $1`,
    [raw],
  )
  if (!session || !session.active) return null
  if (new Date(session.expires_at).getTime() < Date.now()) {
    await sql('DELETE FROM sessions WHERE token = $1', [raw])
    return null
  }
  return {
    id: session.id,
    name: session.name,
    username: session.username,
    role: session.role,
    livreurId: session.livreur_id,
  }
}

async function loadRoleAccess() {
  const rows = await sql<{ role: string; route: string }>('SELECT role, route FROM role_access')
  const out: Record<string, string[]> = {}
  for (const r of rows) {
    out[r.role] = out[r.role] || []
    out[r.role].push(r.route)
  }
  return out
}

function roleHasModule(role: string, modulePath: string, roleAccess: Record<string, string[]>): boolean {
  if (role === 'superadmin') return true
  const routes = roleAccess[role] || []
  return routes.includes(modulePath)
}

function mapProduct(r: Record<string, unknown>) {
  return {
    id: r.id,
    name: r.name,
    brand: r.brand,
    category: r.category,
    sku: r.sku,
    price: r.price,
    cost: r.cost,
    quantity: r.quantity,
    lowStockThreshold: r.low_stock_threshold,
    unit: r.unit,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }
}

function mapSale(r: Record<string, unknown>) {
  return {
    id: r.id,
    items: JSON.parse(String(r.items_json)),
    subtotal: r.subtotal,
    reduction: r.reduction,
    deliveryFee: r.delivery_fee,
    total: r.total,
    paymentMethod: r.payment_method,
    status: r.status,
    withDelivery: Boolean(r.with_delivery),
    customerName: r.customer_name || undefined,
    note: r.note || undefined,
    sellerId: r.seller_id || undefined,
    sellerName: r.seller_name || undefined,
    createdAt: r.created_at,
    paidAt: r.paid_at || undefined,
    paidById: r.paid_by_id || undefined,
    paidByName: r.paid_by_name || undefined,
    cancelledAt: r.cancelled_at || undefined,
    cancelledById: r.cancelled_by_id || undefined,
    cancelledByName: r.cancelled_by_name || undefined,
  }
}

function mapDelivery(r: Record<string, unknown>) {
  return {
    id: r.id,
    customerName: r.customer_name,
    customerPhone: r.customer_phone,
    address: r.address,
    city: r.city,
    items: JSON.parse(String(r.items_json)),
    deliveryFee: r.delivery_fee,
    total: r.total,
    status: r.status,
    trackingCode: r.tracking_code,
    carrierId: r.carrier_id || undefined,
    carrier: r.carrier || undefined,
    saleId: r.sale_id || undefined,
    note: r.note || undefined,
    paymentConfirmedAt: r.payment_confirmed_at || undefined,
    paymentConfirmedById: r.payment_confirmed_by_id || undefined,
    paymentConfirmedByName: r.payment_confirmed_by_name || undefined,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    deliveredAt: r.delivered_at || undefined,
    courierCost: Number(r.courier_cost || 0),
    extraFees: Number(r.extra_fees || 0),
    courierSettlementStatus: String(r.courier_settlement_status || 'non_réglé'),
    courierSettledAt: r.courier_settled_at || undefined,
    courierSettledById: r.courier_settled_by_id || undefined,
    courierSettledByName: r.courier_settled_by_name || undefined,
  }
}

/** Staff follow-up view — no customer phone or street address. */
function mapDeliveryLimited(r: Record<string, unknown>) {
  const full = mapDelivery(r)
  return {
    ...full,
    customerPhone: '',
    address: '',
    note: undefined,
  }
}

function mapLivreur(r: Record<string, unknown>) {
  return {
    id: r.id,
    name: r.name,
    birthDate: r.birth_date,
    residence: r.residence,
    contact1: r.contact1,
    contact2: r.contact2,
    idNumber: r.id_number,
    licenseNumber: r.license_number,
    // Never echo base64 identity photos in JSON responses (large + sensitive).
    idPhotoRecto: undefined,
    idPhotoVerso: undefined,
    licensePhotoRecto: undefined,
    licensePhotoVerso: undefined,
    hasIdPhotoRecto: Boolean(r.id_photo_recto),
    hasIdPhotoVerso: Boolean(r.id_photo_verso),
    hasLicensePhotoRecto: Boolean(r.license_photo_recto),
    hasLicensePhotoVerso: Boolean(r.license_photo_verso),
    activityStartDate: r.activity_start_date,
    emergencyContactName: r.emergency_contact_name,
    emergencyContactPhone: r.emergency_contact_phone,
    note: r.note || undefined,
    active: Boolean(r.active),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }
}

/** List/picker fields only — no phone, national ID, license docs, photos, or emergency PII. */
function mapLivreurSummary(r: Record<string, unknown>) {
  return {
    id: r.id,
    name: r.name,
    birthDate: '',
    residence: '',
    contact1: '',
    contact2: '',
    idNumber: '',
    licenseNumber: '',
    activityStartDate: '',
    emergencyContactName: '',
    emergencyContactPhone: '',
    active: Boolean(r.active),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }
}

function mapProductForRole(r: Record<string, unknown>, includeCost: boolean) {
  const p = mapProduct(r)
  if (includeCost) return p
  return { ...p, cost: 0 }
}

function mapMovement(r: Record<string, unknown>) {
  return {
    id: r.id,
    productId: r.product_id,
    type: r.type,
    quantity: r.quantity,
    previousQuantity: r.previous_quantity,
    newQuantity: r.new_quantity,
    note: r.note || undefined,
    relatedSaleId: r.related_sale_id || undefined,
    relatedDeliveryId: r.related_delivery_id || undefined,
    createdAt: r.created_at,
  }
}

function mapUser(r: Record<string, unknown>) {
  return {
    id: r.id,
    name: r.name,
    username: r.username,
    role: r.role,
    livreurId: r.livreur_id || undefined,
    active: Boolean(r.active),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }
}

function matchPath(pathname: string, pattern: string): Record<string, string> | null {
  const pathParts = pathname.split('/').filter(Boolean)
  const patternParts = pattern.split('/').filter(Boolean)
  if (pathParts.length !== patternParts.length) return null
  const params: Record<string, string> = {}
  for (let i = 0; i < patternParts.length; i++) {
    const pp = patternParts[i]!
    const vp = pathParts[i]!
    if (pp.startsWith(':')) {
      params[pp.slice(1)] = decodeURIComponent(vp)
    } else if (pp !== vp) {
      return null
    }
  }
  return params
}

const MAX_JSON_BODY_BYTES = 256 * 1024
const MAX_PHOTO_CHARS = 120_000

async function readJsonBody(request: Request): Promise<unknown> {
  const declared = Number(request.headers.get('content-length') || 0)
  if (declared > MAX_JSON_BODY_BYTES) {
    throw Object.assign(new Error('Payload too large'), { status: 413 })
  }
  const text = await request.text()
  if (text.length > MAX_JSON_BODY_BYTES) {
    throw Object.assign(new Error('Payload too large'), { status: 413 })
  }
  if (!text) return {}
  try {
    return JSON.parse(text)
  } catch {
    throw Object.assign(new Error('Invalid JSON'), { status: 400 })
  }
}

function clipPhotoField(value: unknown): string | null {
  if (value == null || value === '') return null
  const s = String(value)
  if (s.length > MAX_PHOTO_CHARS) {
    throw Object.assign(new Error('Photo trop volumineuse.'), { status: 413 })
  }
  return s
}

function requireModule(user: AuthUser, roleAccess: Record<string, string[]>, ...modulePaths: string[]) {
  if (modulePaths.some((m) => roleHasModule(user.role, m, roleAccess))) return null
  return json(403, { error: 'Accès refusé.' })
}

function requireRoles(user: AuthUser, ...roles: string[]) {
  if (user.role === 'superadmin' || roles.includes(user.role)) return null
  return json(403, { error: 'Accès refusé.' })
}

function denyRoles(user: AuthUser, ...roles: string[]) {
  if (roles.includes(user.role)) return json(403, { error: 'Accès refusé.' })
  return null
}

export async function handleApiRequest(request: Request): Promise<Response> {
  const origin = request.headers.get('Origin')
  const requestUrl = request.url
  const respond = (status: number, body: unknown) => {
    const headers = new Headers()
    securityHeaders(headers, origin, requestUrl)
    return json(status, body, headers)
  }

  try {
    await initDbOnce()
  } catch (error) {
    console.error('API DB init failed', lastDbInitCode || 'DB_CONNECT', lastDbInitReason, error)
    // Public body stays minimal (no env flags). Optional stable code only.
    return respond(503, {
      error: 'Base de données indisponible. Réessayez dans un instant ou contactez un administrateur.',
      code: lastDbInitCode || 'DB_CONNECT',
    })
  }

  const url = new URL(request.url)
  let pathname = url.pathname
  if (pathname.length > 1 && pathname.endsWith('/')) {
    pathname = pathname.slice(0, -1)
  }

  if (request.method === 'OPTIONS') {
    const headers = new Headers()
    securityHeaders(headers, origin, requestUrl)
    return new Response(null, { status: 204, headers })
  }

  if (!pathname.startsWith('/api')) {
    return respond(404, { error: 'Not found.' })
  }

  // Block sensitive path prefixes if somehow routed here
  if (
    pathname === '/data' ||
    pathname.startsWith('/data/') ||
    pathname === '/server' ||
    pathname.startsWith('/server/') ||
    pathname === '/.runtime' ||
    pathname.startsWith('/.runtime/')
  ) {
    return respond(404, { error: 'Not found.' })
  }

  const method = request.method.toUpperCase()

  try {
    // ——— Health ———
    if (method === 'GET' && pathname === '/api/health') {
      return respond(200, { ok: true, service: 'eclat-plus-api' })
    }

    // ——— Auth login (public) ———
    if (method === 'POST' && pathname === '/api/auth/login') {
      const body = (await readJsonBody(request)) as Record<string, unknown>
      const username = String(body?.username || '')
        .trim()
        .toLowerCase()
      const password = String(body?.password || '')
      const limited = await rateLimitLogin(request, username)
      if (limited) {
        const headers = new Headers(limited.headers)
        securityHeaders(headers, origin, requestUrl)
        return new Response(limited.body, { status: limited.status, headers })
      }
      const userCount = Number(
        (await sqlOne<{ c: string | number }>('SELECT COUNT(*)::int AS c FROM users'))?.c || 0,
      )
      // Do not leak bootstrap / empty-db state — same message as bad credentials.
      if (userCount === 0) {
        return respond(401, { error: 'Identifiant ou mot de passe incorrect.' })
      }
      const user = await sqlOne<Record<string, unknown>>(
        'SELECT * FROM users WHERE lower(username) = $1 AND active = 1',
        [username],
      )
      const stored = user ? String(user.password || '') : ''
      if (!user || !verifyPassword(password, stored)) {
        return respond(401, { error: 'Identifiant ou mot de passe incorrect.' })
      }
      const token = randomBytes(32).toString('hex')
      const t = now()
      const expires = new Date(Date.now() + TOKEN_TTL_MS).toISOString()
      await sql('INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES ($1, $2, $3, $4)', [
        token,
        user.id,
        t,
        expires,
      ])
      return respond(200, {
        token,
        user: {
          id: user.id,
          name: user.name,
          username: user.username,
          role: user.role,
          livreurId: user.livreur_id || undefined,
        },
      })
    }

    // ——— Staff signup request (no privileged roles; inactive until admin approves) ———
    // Public self-signup never grants admin/superadmin and never issues a session.
    const SIGNUP_ROLES = ['vendeur', 'magasinier', 'livreur'] as const

    if (method === 'POST' && pathname === '/api/auth/register') {
      // Closed by default on public hosts — enable explicitly with ALLOW_PUBLIC_SIGNUP=1.
      const signupOpen =
        process.env.ALLOW_PUBLIC_SIGNUP === '1' || process.env.ALLOW_PUBLIC_SIGNUP === 'true'
      if (!signupOpen) {
        return respond(403, {
          error: 'Les demandes d’accès publiques sont fermées. Contactez un gérant.',
        })
      }
      const body = (await readJsonBody(request)) as Record<string, unknown>
      const name = String(body?.name || '').trim()
      const username = String(body?.username || '')
        .trim()
        .toLowerCase()
      const password = String(body?.password || '')
      const role = String(body?.role || '').trim() as (typeof SIGNUP_ROLES)[number]
      const limited = await rateLimitRegister(request, username)
      if (limited) {
        const headers = new Headers(limited.headers)
        securityHeaders(headers, origin, requestUrl)
        return new Response(limited.body, { status: limited.status, headers })
      }
      if (!name || name.length < 2) {
        return respond(400, { error: 'Indiquez votre nom (2 caractères minimum).' })
      }
      if (!username || username.length < 3) {
        return respond(400, { error: 'Identifiant : 3 caractères minimum.' })
      }
      if (!/^[a-z0-9._-]+$/.test(username)) {
        return respond(400, { error: 'Identifiant : lettres minuscules, chiffres, . _ - uniquement.' })
      }
      // Reject admin / superadmin / unknown — only operational staff modes.
      if (!(SIGNUP_ROLES as readonly string[]).includes(role)) {
        return respond(400, { error: 'Mode d’accès invalide. Gérance et direction sont réservés.' })
      }
      const policyError = validatePasswordPolicy(password)
      if (policyError) return respond(400, { error: policyError })

      const existing = await sqlOne<{ id: string }>('SELECT id FROM users WHERE lower(username) = $1', [
        username,
      ])
      // Same response whether username is free or taken — avoid account enumeration.
      if (existing) {
        return respond(201, { pending: true, message: REGISTER_PENDING_MESSAGE })
      }

      const t = now()
      const userId = newId('usr')
      let livreurId: string | null = null
      try {
        await withTransaction(async (q) => {
          if (role === 'livreur') {
            livreurId = newId('liv')
            await q(
              `INSERT INTO livreurs (id, name, birth_date, residence, contact1, contact2, id_number, license_number,
                activity_start_date, emergency_contact_name, emergency_contact_phone, active, created_at, updated_at)
               VALUES ($1, $2, '', '', '', '', '', '', '', '', '', 0, $3, $3)`,
              [livreurId, name, t],
            )
          }
          // active = 0 → pending admin/superadmin approval; no session until then
          await q(
            `INSERT INTO users (id, name, username, password, role, livreur_id, active, created_at, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, 0, $7, $7)`,
            [userId, name, username, hashPassword(password), role, livreurId, t],
          )
        })
      } catch {
        // Unique race or DB error — same public message as success (no enumeration).
        return respond(201, { pending: true, message: REGISTER_PENDING_MESSAGE })
      }

      return respond(201, {
        pending: true,
        message: REGISTER_PENDING_MESSAGE,
      })
    }

    // ——— Forgot password (public): queue a new password for admin/superadmin approval ———
    if (method === 'POST' && pathname === '/api/auth/forgot-password') {
      const body = (await readJsonBody(request)) as Record<string, unknown>
      const username = String(body?.username || '')
        .trim()
        .toLowerCase()
      const password = String(body?.password || '')
      const confirm = String(body?.confirmPassword || body?.passwordConfirm || '')
      const limited = await rateLimitForgot(request, username)
      if (limited) {
        const headers = new Headers(limited.headers)
        securityHeaders(headers, origin, requestUrl)
        return new Response(limited.body, { status: limited.status, headers })
      }
      if (!username || username.length < 3) {
        return respond(400, { error: 'Identifiant : 3 caractères minimum.' })
      }
      if (password !== confirm) {
        return respond(400, { error: 'Les mots de passe ne correspondent pas.' })
      }
      const policyError = validatePasswordPolicy(password)
      if (policyError) return respond(400, { error: policyError })

      const target = await sqlOne<{ id: string; role: string; active: number }>(
        'SELECT id, role, active FROM users WHERE lower(username) = $1',
        [username],
      )
      // Same public response whether the account exists or not — avoid enumeration.
      if (!target || Number(target.active) !== 1) {
        return respond(200, { pending: true, message: FORGOT_PENDING_MESSAGE })
      }

      const t = now()
      const resetId = newId('pwr')
      await sql(
        `UPDATE password_resets SET status = 'rejected', resolved_at = $1, resolved_by = 'system'
         WHERE user_id = $2 AND status = 'pending'`,
        [t, target.id],
      )
      await sql(
        `INSERT INTO password_resets (id, user_id, username, password_hash, status, created_at)
         VALUES ($1, $2, $3, $4, 'pending', $5)`,
        [resetId, target.id, username, hashPassword(password), t],
      )
      return respond(200, { pending: true, message: FORGOT_PENDING_MESSAGE })
    }

    // ——— SMS Windows agent (machine auth; additive; before user session gate) ———
    if (pathname.startsWith('/api/sms-agent')) {
      const smsResponse = await handleSmsAgentRequest({
        method,
        pathname,
        request,
        respond,
        readJsonBody,
        getUserByToken,
      })
      if (smsResponse) return withCors(smsResponse, origin, requestUrl)
    }

    const authHeader = request.headers.get('authorization')
    const user = await getUserByToken(authHeader)
    if (!user) {
      return respond(401, { error: 'Non authentifié.' })
    }

    const roleAccess = await loadRoleAccess()
    const authed = user

    if (method !== 'GET' && method !== 'HEAD' && pathname !== '/api/auth/logout') {
      const limited = await rateLimitWrite(request, authed.id)
      if (limited) {
        const headers = new Headers(limited.headers)
        securityHeaders(headers, origin, requestUrl)
        return new Response(limited.body, { status: limited.status, headers })
      }
    }

    if (method === 'POST' && pathname === '/api/auth/logout') {
      const raw = String(authHeader || '').replace(/^Bearer\s+/i, '')
      await sql('DELETE FROM sessions WHERE token = $1', [raw])
      return respond(200, { ok: true })
    }

    if (method === 'GET' && pathname === '/api/auth/me') {
      return respond(200, { user: authed, roleAccess })
    }

    if (method === 'GET' && pathname === '/api/bootstrap') {
      return respond(200, {
        data: { products: [], sales: [], deliveries: [], movements: [], livreurs: [], version: 8 },
        users: [],
        roleAccess,
        modules: {
          stock: roleHasModule(authed.role, '/stock', roleAccess),
          ventes: roleHasModule(authed.role, '/ventes', roleAccess),
          livraisons: roleHasModule(authed.role, '/livraisons', roleAccess),
          livreurs: roleHasModule(authed.role, '/livreurs', roleAccess),
          rapports: roleHasModule(authed.role, '/rapports', roleAccess),
          utilisateurs: roleHasModule(authed.role, '/utilisateurs', roleAccess) || authed.role === 'admin',
        },
      })
    }

    // Lightweight change marker so other sessions can refresh ventes/livraisons
    // as soon as a livreur (or gérant) updates a delivery-linked record.
    if (method === 'GET' && pathname === '/api/sync') {
      const denied = requireModule(authed, roleAccess, '/ventes', '/livraisons', '/rapports', '/stock')
      if (denied) return withCors(denied, origin, requestUrl)
      const [deliveries, sales, products, movements] = await Promise.all([
        sqlOne<{ c: string; t: string | null }>(
          `SELECT COUNT(*)::text AS c, COALESCE(MAX(updated_at), '') AS t FROM deliveries`,
        ),
        sqlOne<{ c: string; t: string | null }>(
          `SELECT COUNT(*)::text AS c,
                  COALESCE(MAX(COALESCE(cancelled_at, paid_at, created_at)), '') AS t
           FROM sales`,
        ),
        sqlOne<{ c: string; t: string | null }>(
          `SELECT COUNT(*)::text AS c, COALESCE(MAX(updated_at), '') AS t FROM products`,
        ),
        sqlOne<{ c: string; t: string | null }>(
          `SELECT COUNT(*)::text AS c, COALESCE(MAX(created_at), '') AS t FROM movements`,
        ),
      ])
      const revision = [
        `d:${deliveries?.c || '0'}:${deliveries?.t || ''}`,
        `s:${sales?.c || '0'}:${sales?.t || ''}`,
        `p:${products?.c || '0'}:${products?.t || ''}`,
        `m:${movements?.c || '0'}:${movements?.t || ''}`,
      ].join('|')
      return respond(200, { revision })
    }

    // ——— Products ———
    if (method === 'GET' && pathname === '/api/products') {
      const denied = requireModule(authed, roleAccess, '/stock', '/ventes', '/rapports')
      if (denied) return withCors(denied, origin, requestUrl)
      // Supplier cost is inventory/management data — not for caisse (/rapports alone).
      const includeCost =
        authed.role === 'superadmin' ||
        authed.role === 'admin' ||
        authed.role === 'magasinier' ||
        (authed.role !== 'vendeur' &&
          authed.role !== 'livreur' &&
          roleHasModule(authed.role, '/stock', roleAccess))
      const products = (await sql<Record<string, unknown>>('SELECT * FROM products ORDER BY name')).map((r) =>
        mapProductForRole(r, includeCost),
      )
      return respond(200, { products })
    }

    if (method === 'POST' && pathname === '/api/products') {
      const denied = requireModule(authed, roleAccess, '/stock')
      if (denied) return withCors(denied, origin, requestUrl)
      const p = (await readJsonBody(request)) as Record<string, unknown>
      const t = now()
      const row = {
        id: newId('prd'),
        name: String(p.name || '').trim(),
        brand: String(p.brand || '').trim(),
        category: String(p.category || 'autre'),
        sku: String(p.sku || '').trim(),
        price: Number(p.price) || 0,
        cost: Number(p.cost) || 0,
        quantity: Number(p.quantity) || 0,
        low_stock_threshold: Number(p.lowStockThreshold) || 0,
        unit: String(p.unit || 'unité'),
        created_at: t,
        updated_at: t,
      }
      await sql(
        `INSERT INTO products (id, name, brand, category, sku, price, cost, quantity, low_stock_threshold, unit, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [
          row.id,
          row.name,
          row.brand,
          row.category,
          row.sku,
          row.price,
          row.cost,
          row.quantity,
          row.low_stock_threshold,
          row.unit,
          row.created_at,
          row.updated_at,
        ],
      )
      if (row.quantity > 0) {
        await sql(
          `INSERT INTO movements (id, product_id, type, quantity, previous_quantity, new_quantity, note, created_at)
           VALUES ($1, $2, 'entrée', $3, 0, $4, 'Stock initial', $5)`,
          [newId('mov'), row.id, row.quantity, row.quantity, t],
        )
      }
      return respond(200, { product: mapProduct(row) })
    }

    {
      const params = matchPath(pathname, '/api/products/:id')
      if (params && method === 'PATCH') {
        const denied = requireModule(authed, roleAccess, '/stock')
        if (denied) return withCors(denied, origin, requestUrl)
        const existing = await sqlOne<Record<string, unknown>>('SELECT * FROM products WHERE id = $1', [params.id])
        if (!existing) return respond(404, { error: 'Produit introuvable.' })
        const p = (await readJsonBody(request)) as Record<string, unknown>
        const t = now()
        const next: Record<string, unknown> = {
          ...existing,
          name: p.name !== undefined ? String(p.name).trim() : existing.name,
          brand: p.brand !== undefined ? String(p.brand).trim() : existing.brand,
          category: p.category ?? existing.category,
          sku: p.sku !== undefined ? String(p.sku).trim() : existing.sku,
          price: p.price !== undefined ? Number(p.price) : existing.price,
          cost: p.cost !== undefined ? Number(p.cost) : existing.cost,
          low_stock_threshold:
            p.lowStockThreshold !== undefined ? Number(p.lowStockThreshold) : existing.low_stock_threshold,
          unit: p.unit !== undefined ? String(p.unit).trim() : existing.unit,
          updated_at: t,
        }
        await sql(
          `UPDATE products SET name=$1, brand=$2, category=$3, sku=$4, price=$5, cost=$6,
           low_stock_threshold=$7, unit=$8, updated_at=$9 WHERE id=$10`,
          [
            next.name,
            next.brand,
            next.category,
            next.sku,
            next.price,
            next.cost,
            next.low_stock_threshold,
            next.unit,
            next.updated_at,
            next.id,
          ],
        )
        return respond(200, { product: mapProduct(next) })
      }
      if (params && method === 'DELETE') {
        const denied = requireModule(authed, roleAccess, '/stock')
        if (denied) return withCors(denied, origin, requestUrl)
        await sql('DELETE FROM products WHERE id = $1', [params.id])
        return respond(200, { ok: true })
      }
    }

    {
      const params = matchPath(pathname, '/api/products/:id/adjust')
      if (params && method === 'POST') {
        const denied = requireModule(authed, roleAccess, '/stock')
        if (denied) return withCors(denied, origin, requestUrl)
        const product = await sqlOne<Record<string, unknown>>('SELECT * FROM products WHERE id = $1', [params.id])
        if (!product) return respond(404, { error: 'Produit introuvable.' })
        const body = (await readJsonBody(request)) as Record<string, unknown>
        const delta = Number(body?.delta) || 0
        const note = String(body?.note || '').trim() || undefined
        const prev = Number(product.quantity)
        const nextQty = prev + delta
        if (nextQty < 0) return respond(400, { error: 'Stock insuffisant.' })
        const t = now()
        await sql('UPDATE products SET quantity = $1, updated_at = $2 WHERE id = $3', [nextQty, t, product.id])
        await sql(
          `INSERT INTO movements (id, product_id, type, quantity, previous_quantity, new_quantity, note, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [newId('mov'), product.id, delta >= 0 ? 'entrée' : 'sortie', Math.abs(delta), prev, nextQty, note ?? null, t],
        )
        return respond(200, { ok: true })
      }
    }

    // ——— Sales ———
    if (method === 'GET' && pathname === '/api/sales') {
      const denied = requireModule(authed, roleAccess, '/ventes', '/rapports')
      if (denied) return withCors(denied, origin, requestUrl)
      // Shop-wide ledger: gérants only. Other staff (e.g. vendeur) see their own sales.
      const canSeeAllSales = authed.role === 'admin' || authed.role === 'superadmin'
      const saleRows = canSeeAllSales
        ? await sql<Record<string, unknown>>('SELECT * FROM sales ORDER BY created_at DESC')
        : await sql<Record<string, unknown>>(
            'SELECT * FROM sales WHERE seller_id = $1 ORDER BY created_at DESC',
            [authed.id],
          )
      return respond(200, { sales: saleRows.map(mapSale) })
    }

    if (method === 'POST' && pathname === '/api/sales') {
      const denied = requireModule(authed, roleAccess, '/ventes')
      if (denied) return withCors(denied, origin, requestUrl)
      const body = (await readJsonBody(request)) as Record<string, unknown>
      const itemsInput = Array.isArray(body.items) ? body.items : []
      if (!itemsInput.length) return respond(400, { error: 'Ajoutez au moins un article.' })

      const saleItems: {
        productId: string
        productName: string
        quantity: number
        unitPrice: number
        lineTotal: number
      }[] = []
      let subtotal = 0
      for (const line of itemsInput as { productId?: string; quantity?: number }[]) {
        const product = await sqlOne<Record<string, unknown>>('SELECT * FROM products WHERE id = $1', [
          line.productId,
        ])
        if (!product) return respond(400, { error: 'Produit introuvable.' })
        const qty = Number(line.quantity) || 0
        if (qty <= 0) return respond(400, { error: 'Quantité invalide.' })
        if (Number(product.quantity) < qty) {
          return respond(400, { error: `Stock insuffisant pour ${product.name}.` })
        }
        const unitPrice = Number(product.price)
        const lineTotal = unitPrice * qty
        subtotal += lineTotal
        saleItems.push({
          productId: String(product.id),
          productName: String(product.name),
          quantity: qty,
          unitPrice,
          lineTotal,
        })
      }

      const reduction = Math.max(0, Math.round(Number(body.reduction) || 0))
      if (reduction > subtotal) {
        return respond(400, { error: 'La réduction ne peut pas dépasser le total des articles.' })
      }

      const createDelivery = body.createDelivery as Record<string, unknown> | undefined
      let deliveryFee = 0
      let carrierId: string | undefined
      let carrierName: string | undefined
      if (createDelivery) {
        deliveryFee = Math.max(0, Math.round(Number(createDelivery.deliveryFee) || 0))
        const livreur = await sqlOne<Record<string, unknown>>(
          'SELECT * FROM livreurs WHERE id = $1 AND active = 1',
          [createDelivery.carrierId],
        )
        if (!livreur) return respond(400, { error: 'Livreur invalide ou inactif.' })
        carrierId = String(livreur.id)
        carrierName = String(livreur.name)
      }

      const total = Math.max(0, subtotal - reduction) + deliveryFee
      const withDelivery = Boolean(createDelivery)
      const t = now()
      const status = withDelivery ? 'en_attente' : 'payée'

      const saleId = await withTransaction(async (q) => {
        const seq = await nextSaleSequence(q)
        const id = formatSaleNumber(seq)
        await q(
          `INSERT INTO sales (id, items_json, subtotal, reduction, delivery_fee, total, payment_method, status, with_delivery,
            customer_name, note, seller_id, seller_name, created_at, paid_at, paid_by_id, paid_by_name)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)`,
          [
            id,
            JSON.stringify(saleItems),
            subtotal,
            reduction,
            deliveryFee,
            total,
            body.paymentMethod || 'espèces',
            status,
            withDelivery ? 1 : 0,
            typeof body.customerName === 'string' ? body.customerName.trim() || null : null,
            typeof body.note === 'string' ? body.note.trim() || null : null,
            authed.id,
            authed.name,
            t,
            withDelivery ? null : t,
            withDelivery ? null : authed.id,
            withDelivery ? null : authed.name,
          ],
        )

        for (const item of saleItems) {
          const productRows = await q<Record<string, unknown>>('SELECT * FROM products WHERE id = $1', [
            item.productId,
          ])
          const product = productRows[0]!
          const prev = Number(product.quantity)
          const nextQty = prev - item.quantity
          await q('UPDATE products SET quantity = $1, updated_at = $2 WHERE id = $3', [nextQty, t, item.productId])
          await q(
            `INSERT INTO movements (id, product_id, type, quantity, previous_quantity, new_quantity, note, related_sale_id, created_at)
             VALUES ($1, $2, 'vente', $3, $4, $5, $6, $7, $8)`,
            [newId('mov'), item.productId, item.quantity, prev, nextQty, `Vente ${id}`, id, t],
          )
        }

        if (createDelivery && carrierId) {
          const dlvId = newId('dlv')
          await q(
            `INSERT INTO deliveries (id, customer_name, customer_phone, address, city, items_json, delivery_fee, total, status,
              tracking_code, carrier_id, carrier, sale_id, created_by_id, created_at, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'en_préparation', $9, $10, $11, $12, $13, $14, $15)`,
            [
              dlvId,
              typeof body.customerName === 'string' ? body.customerName.trim() || 'Client' : 'Client',
              String(createDelivery.customerPhone || '').trim(),
              String(createDelivery.address || '').trim(),
              String(createDelivery.city || '').trim(),
              JSON.stringify(saleItems),
              deliveryFee,
              total,
              trackingCode(),
              carrierId,
              carrierName,
              id,
              authed.id,
              t,
              t,
            ],
          )
        }
        return id
      })

      const sale = mapSale((await sqlOne<Record<string, unknown>>('SELECT * FROM sales WHERE id = $1', [saleId]))!)
      return respond(200, { sale })
    }

    {
      const params = matchPath(pathname, '/api/sales/:id')
      if (params && method === 'PATCH') {
        // Only gérants (admin / superadmin) may edit a sale; linked deliveries are synced.
        const denied = requireRoles(authed, 'admin')
        if (denied) return withCors(denied, origin, requestUrl)
        const deniedModule = requireModule(authed, roleAccess, '/ventes')
        if (deniedModule) return withCors(deniedModule, origin, requestUrl)

        const sale = await sqlOne<Record<string, unknown>>('SELECT * FROM sales WHERE id = $1', [params.id])
        if (!sale) return respond(404, { error: 'Vente introuvable.' })
        if (String(sale.status) === 'annulée') {
          return respond(400, { error: 'Impossible de modifier une vente annulée.' })
        }

        const body = (await readJsonBody(request)) as Record<string, unknown>
        const itemsInput = Array.isArray(body.items) ? body.items : []
        if (!itemsInput.length) return respond(400, { error: 'Ajoutez au moins un article.' })

        const oldItems = JSON.parse(String(sale.items_json)) as {
          productId: string
          quantity: number
        }[]
        const oldQtyByProduct = new Map<string, number>()
        for (const item of oldItems) {
          oldQtyByProduct.set(item.productId, (oldQtyByProduct.get(item.productId) || 0) + item.quantity)
        }

        const saleItems: {
          productId: string
          productName: string
          quantity: number
          unitPrice: number
          lineTotal: number
        }[] = []
        let subtotal = 0
        const newQtyByProduct = new Map<string, number>()

        for (const line of itemsInput as { productId?: string; quantity?: number }[]) {
          const product = await sqlOne<Record<string, unknown>>('SELECT * FROM products WHERE id = $1', [
            line.productId,
          ])
          if (!product) return respond(400, { error: 'Produit introuvable.' })
          const qty = Number(line.quantity) || 0
          if (qty <= 0) return respond(400, { error: 'Quantité invalide.' })
          const productId = String(product.id)
          newQtyByProduct.set(productId, (newQtyByProduct.get(productId) || 0) + qty)
          const unitPrice = Number(product.price)
          const lineTotal = unitPrice * qty
          subtotal += lineTotal
          saleItems.push({
            productId,
            productName: String(product.name),
            quantity: qty,
            unitPrice,
            lineTotal,
          })
        }

        for (const [productId, newQty] of newQtyByProduct) {
          const product = await sqlOne<Record<string, unknown>>('SELECT * FROM products WHERE id = $1', [
            productId,
          ])
          if (!product) return respond(400, { error: 'Produit introuvable.' })
          const available = Number(product.quantity) + (oldQtyByProduct.get(productId) || 0)
          if (newQty > available) {
            return respond(400, { error: `Stock insuffisant pour ${product.name}.` })
          }
        }

        const reduction = Math.max(0, Math.round(Number(body.reduction) || 0))
        if (reduction > subtotal) {
          return respond(400, { error: 'La réduction ne peut pas dépasser le total des articles.' })
        }

        const withDelivery = Boolean(sale.with_delivery)
        let deliveryFee = Math.max(0, Math.round(Number(sale.delivery_fee) || 0))
        const deliveryPatch = body.delivery as Record<string, unknown> | undefined
        if (withDelivery && body.deliveryFee !== undefined) {
          deliveryFee = Math.max(0, Math.round(Number(body.deliveryFee) || 0))
        }

        let carrierId: string | undefined
        let carrierName: string | undefined
        if (withDelivery && deliveryPatch?.carrierId) {
          const livreur = await sqlOne<Record<string, unknown>>(
            'SELECT * FROM livreurs WHERE id = $1 AND active = 1',
            [deliveryPatch.carrierId],
          )
          if (!livreur) return respond(400, { error: 'Livreur invalide ou inactif.' })
          carrierId = String(livreur.id)
          carrierName = String(livreur.name)
        }

        if (withDelivery && deliveryPatch) {
          const phone = String(deliveryPatch.customerPhone || '').trim()
          if (!phone) return respond(400, { error: 'Téléphone de livraison requis.' })
          if (!String(deliveryPatch.address || '').trim()) {
            return respond(400, { error: 'Adresse de livraison requise.' })
          }
          if (!String(deliveryPatch.city || '').trim()) {
            return respond(400, { error: 'Ville de livraison requise.' })
          }
        }

        const articlesTotal = Math.max(0, subtotal - reduction)
        const deliveryTotal = articlesTotal + (withDelivery ? deliveryFee : 0)
        const total = withDelivery && String(sale.status) === 'payée' ? articlesTotal : deliveryTotal
        const customerName =
          typeof body.customerName === 'string' ? body.customerName.trim() || null : null
        const note = typeof body.note === 'string' ? body.note.trim() || null : null
        const paymentMethod =
          typeof body.paymentMethod === 'string' && body.paymentMethod
            ? body.paymentMethod
            : String(sale.payment_method || 'espèces')
        const t = now()

        const productIds = new Set([...oldQtyByProduct.keys(), ...newQtyByProduct.keys()])

        await withTransaction(async (q) => {
          for (const productId of productIds) {
            const oldQty = oldQtyByProduct.get(productId) || 0
            const newQty = newQtyByProduct.get(productId) || 0
            const delta = newQty - oldQty
            if (delta === 0) continue
            const productRows = await q<Record<string, unknown>>('SELECT * FROM products WHERE id = $1', [
              productId,
            ])
            const product = productRows[0]
            if (!product) continue
            const prev = Number(product.quantity)
            const nextQty = prev - delta
            await q('UPDATE products SET quantity = $1, updated_at = $2 WHERE id = $3', [
              nextQty,
              t,
              productId,
            ])
            await q(
              `INSERT INTO movements (id, product_id, type, quantity, previous_quantity, new_quantity, note, related_sale_id, created_at)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
              [
                newId('mov'),
                productId,
                delta > 0 ? 'vente' : 'entrée',
                Math.abs(delta),
                prev,
                nextQty,
                `Modification vente ${sale.id}`,
                sale.id,
                t,
              ],
            )
          }

          await q(
            `UPDATE sales SET items_json=$1, subtotal=$2, reduction=$3, delivery_fee=$4, total=$5,
              payment_method=$6, customer_name=$7, note=$8 WHERE id=$9`,
            [
              JSON.stringify(saleItems),
              subtotal,
              reduction,
              withDelivery ? deliveryFee : Number(sale.delivery_fee) || 0,
              total,
              paymentMethod,
              customerName,
              note,
              sale.id,
            ],
          )

          const linked = await q<Record<string, unknown>>(
            `SELECT * FROM deliveries WHERE sale_id = $1 AND status != 'annulée' ORDER BY created_at DESC LIMIT 1`,
            [sale.id],
          )
          const linkedDelivery = linked[0]
          if (linkedDelivery) {
            const nextPhone = deliveryPatch
              ? String(deliveryPatch.customerPhone || '').trim()
              : String(linkedDelivery.customer_phone || '')
            const nextAddress = deliveryPatch
              ? String(deliveryPatch.address || '').trim()
              : String(linkedDelivery.address || '')
            const nextCity = deliveryPatch
              ? String(deliveryPatch.city || '').trim()
              : String(linkedDelivery.city || '')
            await q(
              `UPDATE deliveries SET customer_name=$1, customer_phone=$2, address=$3, city=$4,
                items_json=$5, delivery_fee=$6, total=$7,
                carrier_id=COALESCE($8, carrier_id), carrier=COALESCE($9, carrier),
                updated_at=$10
               WHERE id=$11`,
              [
                customerName || String(linkedDelivery.customer_name || 'Client'),
                nextPhone,
                nextAddress,
                nextCity,
                JSON.stringify(saleItems),
                deliveryFee,
                deliveryTotal,
                carrierId || null,
                carrierName || null,
                t,
                linkedDelivery.id,
              ],
            )
          }
        })

        const updated = mapSale(
          (await sqlOne<Record<string, unknown>>('SELECT * FROM sales WHERE id = $1', [sale.id]))!,
        )
        const deliveryRow = await sqlOne<Record<string, unknown>>(
          `SELECT * FROM deliveries WHERE sale_id = $1 AND status != 'annulée' ORDER BY created_at DESC LIMIT 1`,
          [sale.id],
        )
        return respond(200, {
          sale: updated,
          delivery: deliveryRow ? mapDelivery(deliveryRow) : undefined,
        })
      }
    }

    {
      const params = matchPath(pathname, '/api/sales/:id/cancel')
      if (params && method === 'POST') {
        const denied = requireRoles(authed, 'superadmin')
        if (denied) return withCors(denied, origin, requestUrl)
        const body = (await readJsonBody(request)) as Record<string, unknown>
        const password = String(body?.password || '')
        const account = await sqlOne<{ password: string }>('SELECT password FROM users WHERE id = $1', [
          authed.id,
        ])
        if (!account || !verifyPassword(password, String(account.password || ''))) {
          return respond(403, { error: 'Mot de passe Super Admin incorrect.' })
        }
        const sale = await sqlOne<Record<string, unknown>>('SELECT * FROM sales WHERE id = $1', [params.id])
        if (!sale) return respond(404, { error: 'Vente introuvable.' })
        if (sale.status === 'annulée') return respond(400, { error: 'Cette vente est déjà annulée.' })

        const t = now()
        const items = JSON.parse(String(sale.items_json)) as { productId: string; quantity: number }[]
        await withTransaction(async (q) => {
          for (const item of items) {
            const productRows = await q<Record<string, unknown>>('SELECT * FROM products WHERE id = $1', [
              item.productId,
            ])
            const product = productRows[0]
            if (!product) continue
            const prev = Number(product.quantity)
            const nextQty = prev + item.quantity
            await q('UPDATE products SET quantity = $1, updated_at = $2 WHERE id = $3', [nextQty, t, item.productId])
            await q(
              `INSERT INTO movements (id, product_id, type, quantity, previous_quantity, new_quantity, note, related_sale_id, created_at)
               VALUES ($1, $2, 'entrée', $3, $4, $5, $6, $7, $8)`,
              [
                newId('mov'),
                item.productId,
                item.quantity,
                prev,
                nextQty,
                `Annulation vente ${sale.id}`,
                sale.id,
                t,
              ],
            )
          }
          await q(
            `UPDATE sales SET status='annulée', cancelled_at=$1, cancelled_by_id=$2, cancelled_by_name=$3 WHERE id=$4`,
            [t, authed.id, authed.name, sale.id],
          )
          await q(`UPDATE deliveries SET status='annulée', updated_at=$1 WHERE sale_id=$2 AND status != 'annulée'`, [
            t,
            sale.id,
          ])
        })
        return respond(200, {
          sale: mapSale((await sqlOne<Record<string, unknown>>('SELECT * FROM sales WHERE id = $1', [sale.id]))!),
        })
      }
    }

    // ——— Movements ———
    if (method === 'GET' && pathname === '/api/movements') {
      const denied = requireModule(authed, roleAccess, '/stock', '/rapports')
      if (denied) return withCors(denied, origin, requestUrl)
      // Full stock ledger: management + magasinier. Others: movements tied to their own sales.
      const canSeeAllMovements =
        authed.role === 'admin' || authed.role === 'superadmin' || authed.role === 'magasinier'
      const movementRows = canSeeAllMovements
        ? await sql<Record<string, unknown>>('SELECT * FROM movements ORDER BY created_at DESC')
        : await sql<Record<string, unknown>>(
            `SELECT m.* FROM movements m
             INNER JOIN sales s ON s.id = m.related_sale_id
             WHERE s.seller_id = $1
             ORDER BY m.created_at DESC`,
            [authed.id],
          )
      return respond(200, { movements: movementRows.map(mapMovement) })
    }

    // ——— Deliveries ———
    async function loadDeliveriesForViewer(): Promise<{
      deliveries: ReturnType<typeof mapDelivery>[]
    }> {
      if (authed.role === 'livreur') {
        if (!authed.livreurId) return { deliveries: [] }
        const rows = await sql<Record<string, unknown>>(
          'SELECT * FROM deliveries WHERE carrier_id = $1 ORDER BY created_at DESC',
          [authed.livreurId],
        )
        return { deliveries: rows.map(mapDelivery) }
      }
      if (authed.role === 'admin' || authed.role === 'superadmin') {
        const rows = await sql<Record<string, unknown>>(
          'SELECT * FROM deliveries ORDER BY created_at DESC',
        )
        return { deliveries: rows.map(mapDelivery) }
      }
      // Caisse / other staff: only deliveries they created or sold — still without phone/street.
      const rows = await sql<Record<string, unknown>>(
        `SELECT d.* FROM deliveries d
         LEFT JOIN sales s ON s.id = d.sale_id
         WHERE d.created_by_id = $1 OR s.seller_id = $1
         ORDER BY d.created_at DESC`,
        [authed.id],
      )
      return { deliveries: rows.map(mapDeliveryLimited) }
    }

    if (method === 'GET' && pathname === '/api/deliveries/mine') {
      const denied = requireModule(authed, roleAccess, '/livraisons')
      if (denied) return withCors(denied, origin, requestUrl)
      return respond(200, await loadDeliveriesForViewer())
    }

    if (method === 'GET' && pathname === '/api/deliveries/mine/situation-du-jour') {
      const denied = requireModule(authed, roleAccess, '/livraisons')
      if (denied) return withCors(denied, origin, requestUrl)
      if (authed.role !== 'livreur' && authed.role !== 'admin' && authed.role !== 'superadmin') {
        return respond(403, { error: 'Réservé à l’espace livreur.' })
      }
      const livreurId =
        authed.role === 'livreur'
          ? authed.livreurId
          : String(new URL(requestUrl).searchParams.get('livreurId') || '') || null
      if (!livreurId) {
        return respond(400, {
          error:
            authed.role === 'livreur'
              ? 'Aucune fiche livreur liée à ce compte.'
              : 'Paramètre livreurId requis.',
        })
      }
      const day = String(new URL(requestUrl).searchParams.get('date') || todayKey())
      const rows = await sql<Record<string, unknown>>(
        `SELECT d.*, s.subtotal AS sale_subtotal, s.reduction AS sale_reduction
         FROM deliveries d
         LEFT JOIN sales s ON s.id = d.sale_id
         WHERE d.carrier_id = $1
         ORDER BY d.created_at DESC`,
        [livreurId],
      )
      const situation = computeLivreurSituationDuJour(
        rows.map((r) => ({
          status: String(r.status || ''),
          total: Number(r.total || 0),
          deliveryFee: Number(r.delivery_fee || 0),
          createdAt: String(r.created_at || ''),
          updatedAt: String(r.updated_at || ''),
          deliveredAt: r.delivered_at ? String(r.delivered_at) : null,
          saleAmount:
            r.sale_subtotal != null
              ? Number(r.sale_subtotal) - Number(r.sale_reduction || 0)
              : null,
        })),
        day,
      )
      return respond(200, { situation })
    }

    if (method === 'GET' && pathname === '/api/deliveries') {
      const denied = requireModule(authed, roleAccess, '/livraisons')
      if (denied) return withCors(denied, origin, requestUrl)
      return respond(200, await loadDeliveriesForViewer())
    }

    {
      const params = matchPath(pathname, '/api/deliveries/:id/status')
      if (params && method === 'PATCH') {
        const denied = requireModule(authed, roleAccess, '/livraisons')
        if (denied) return withCors(denied, origin, requestUrl)
        // Status changes (and COD auto-pay on « livrée ») are limited to the assigned
        // courier or admin/superadmin — not every role that can view /livraisons.
        const canManageStatus =
          authed.role === 'livreur' || authed.role === 'admin' || authed.role === 'superadmin'
        if (!canManageStatus) {
          return respond(403, {
            error: 'Seul le livreur affecté ou un gérant peut modifier le statut d’une livraison.',
          })
        }
        const delivery = await sqlOne<Record<string, unknown>>('SELECT * FROM deliveries WHERE id = $1', [
          params.id,
        ])
        if (!delivery) return respond(404, { error: 'Livraison introuvable.' })

        if (authed.role === 'livreur') {
          if (!authed.livreurId || delivery.carrier_id !== authed.livreurId) {
            return respond(403, { error: 'Cette livraison ne vous est pas affectée.' })
          }
        }

        const body = (await readJsonBody(request)) as Record<string, unknown>
        const status = String(body?.status || '')
        const allowed = ['en_préparation', 'expédiée', 'en_transit', 'livrée', 'non_livrée', 'annulée']
        if (!allowed.includes(status)) return respond(400, { error: 'Statut invalide.' })

        const previousStatus = String(delivery.status || '')
        // Livreurs may progress status until « Livré et payé » / « Non livré » (or cancelled) — then locked.
        if (authed.role === 'livreur') {
          if (previousStatus === 'livrée' || previousStatus === 'non_livrée' || previousStatus === 'annulée') {
            return respond(403, {
              error: 'Cette livraison est déjà validée et ne peut plus être modifiée.',
            })
          }
          const livreurAllowed = ['en_préparation', 'expédiée', 'en_transit', 'livrée', 'non_livrée', 'annulée']
          if (!livreurAllowed.includes(status)) {
            return respond(403, {
              error: 'Le livreur ne peut pas appliquer ce statut.',
            })
          }
        }
        // Unlocking a cancelled delivery requires Super Admin password.
        if (previousStatus === 'annulée' && status !== 'annulée') {
          if (authed.role !== 'superadmin') {
            return respond(403, {
              error: 'Seule la direction (Super Admin) peut modifier une livraison annulée.',
            })
          }
          const account = await sqlOne<{ password: string }>('SELECT password FROM users WHERE id = $1', [
            authed.id,
          ])
          if (!account || !verifyPassword(String(body?.password || ''), String(account.password || ''))) {
            return respond(403, { error: 'Mot de passe Super Admin incorrect.' })
          }
        }

        const t = now()
        let cancelledSaleId: string | undefined
        let paidSaleId: string | undefined
        await withTransaction(async (q) => {
          // « Livré et payé » marks delivery delivered and records COD payment confirmation.
          if (status === 'livrée') {
            await q(
              `UPDATE deliveries SET status=$1, updated_at=$2,
               delivered_at=CASE WHEN delivered_at IS NULL OR delivered_at = '' THEN $3 ELSE delivered_at END,
               payment_confirmed_at=COALESCE(payment_confirmed_at, $3),
               payment_confirmed_by_id=COALESCE(payment_confirmed_by_id, $4),
               payment_confirmed_by_name=COALESCE(payment_confirmed_by_name, $5)
               WHERE id=$6`,
              [status, t, t, authed.id, authed.name, delivery.id],
            )
            const saleId = delivery.sale_id ? String(delivery.sale_id) : ''
            if (saleId) {
              const saleRows = await q<Record<string, unknown>>('SELECT * FROM sales WHERE id = $1', [saleId])
              const sale = saleRows[0]
              if (sale && String(sale.status) === 'en_attente') {
                // Validated delivery: sale amount = articles only; delivery_fee stays tracked apart.
                await q(
                  `UPDATE sales SET status='payée', total=GREATEST(0, subtotal - reduction),
                   paid_at=$1, paid_by_id=$2, paid_by_name=$3 WHERE id=$4`,
                  [t, authed.id, authed.name, sale.id],
                )
                paidSaleId = String(sale.id)
              }
            }
          } else {
            await q(
              `UPDATE deliveries SET status=$1, updated_at=$2, delivered_at=CASE WHEN $3='livrée' THEN $4 ELSE delivered_at END WHERE id=$5`,
              [status, t, status, t, delivery.id],
            )
          }

          // Livreur/admin cancel → linked sale becomes annulée (red/locked) and stock is restored.
          if (status === 'annulée' && previousStatus !== 'annulée') {
            const saleId = delivery.sale_id ? String(delivery.sale_id) : ''
            if (saleId) {
              const saleRows = await q<Record<string, unknown>>('SELECT * FROM sales WHERE id = $1', [saleId])
              const sale = saleRows[0]
              if (sale && String(sale.status) !== 'annulée') {
                const items = JSON.parse(String(sale.items_json)) as {
                  productId: string
                  quantity: number
                }[]
                for (const item of items) {
                  const productRows = await q<Record<string, unknown>>('SELECT * FROM products WHERE id = $1', [
                    item.productId,
                  ])
                  const product = productRows[0]
                  if (!product) continue
                  const prev = Number(product.quantity)
                  const nextQty = prev + item.quantity
                  await q('UPDATE products SET quantity = $1, updated_at = $2 WHERE id = $3', [
                    nextQty,
                    t,
                    item.productId,
                  ])
                  await q(
                    `INSERT INTO movements (id, product_id, type, quantity, previous_quantity, new_quantity, note, related_sale_id, created_at)
                     VALUES ($1, $2, 'entrée', $3, $4, $5, $6, $7, $8)`,
                    [
                      newId('mov'),
                      item.productId,
                      item.quantity,
                      prev,
                      nextQty,
                      `Annulation livraison → vente ${sale.id}`,
                      sale.id,
                      t,
                    ],
                  )
                }
                await q(
                  `UPDATE sales SET status='annulée', cancelled_at=$1, cancelled_by_id=$2, cancelled_by_name=$3 WHERE id=$4`,
                  [t, authed.id, authed.name, sale.id],
                )
                cancelledSaleId = String(sale.id)
              }
            } else {
              // Standalone delivery (no sale): restore stock from delivery lines.
              const items = JSON.parse(String(delivery.items_json || '[]')) as {
                productId?: string
                quantity?: number
              }[]
              for (const item of items) {
                if (!item.productId || !item.quantity) continue
                const productRows = await q<Record<string, unknown>>('SELECT * FROM products WHERE id = $1', [
                  item.productId,
                ])
                const product = productRows[0]
                if (!product) continue
                const prev = Number(product.quantity)
                const nextQty = prev + Number(item.quantity)
                await q('UPDATE products SET quantity = $1, updated_at = $2 WHERE id = $3', [
                  nextQty,
                  t,
                  item.productId,
                ])
                await q(
                  `INSERT INTO movements (id, product_id, type, quantity, previous_quantity, new_quantity, note, related_delivery_id, created_at)
                   VALUES ($1, $2, 'entrée', $3, $4, $5, $6, $7, $8)`,
                  [
                    newId('mov'),
                    item.productId,
                    item.quantity,
                    prev,
                    nextQty,
                    `Annulation livraison ${delivery.tracking_code || delivery.id}`,
                    delivery.id,
                    t,
                  ],
                )
              }
            }
          }
        })

        const linkedSaleId = cancelledSaleId || paidSaleId
        return respond(200, {
          delivery: mapDelivery(
            (await sqlOne<Record<string, unknown>>('SELECT * FROM deliveries WHERE id = $1', [delivery.id]))!,
          ),
          sale: linkedSaleId
            ? mapSale(
                (await sqlOne<Record<string, unknown>>('SELECT * FROM sales WHERE id = $1', [linkedSaleId]))!,
              )
            : undefined,
        })
      }
    }

    {
      const params = matchPath(pathname, '/api/deliveries/:id/confirm-payment')
      if (params && method === 'POST') {
        const denied = requireModule(authed, roleAccess, '/livraisons')
        if (denied) return withCors(denied, origin, requestUrl)
        const canConfirm =
          authed.role === 'livreur' || authed.role === 'admin' || authed.role === 'superadmin'
        if (!canConfirm) {
          return respond(403, {
            error: 'Seul le livreur affecté ou un gérant peut confirmer le paiement d’une livraison.',
          })
        }
        const delivery = await sqlOne<Record<string, unknown>>('SELECT * FROM deliveries WHERE id = $1', [
          params.id,
        ])
        if (!delivery) return respond(404, { error: 'Livraison introuvable.' })
        if (authed.role === 'livreur') {
          if (!authed.livreurId || delivery.carrier_id !== authed.livreurId) {
            return respond(403, { error: 'Cette livraison ne vous est pas affectée.' })
          }
        }
        if (!delivery.sale_id) {
          return respond(400, { error: 'Cette livraison n’est liée à aucune vente.' })
        }
        if (delivery.status === 'annulée') {
          return respond(400, { error: 'Impossible de confirmer le paiement d’une livraison annulée.' })
        }
        const t = now()
        let updatedSale: Record<string, unknown> | undefined
        await withTransaction(async (q) => {
          const saleRows = await q<Record<string, unknown>>('SELECT * FROM sales WHERE id = $1', [
            delivery.sale_id,
          ])
          const sale = saleRows[0]
          if (!sale) throw Object.assign(new Error('Vente introuvable.'), { status: 404 })
          if (sale.status === 'annulée') {
            throw Object.assign(new Error('Cette vente est annulée.'), { status: 400 })
          }
          if (sale.status === 'en_attente') {
            await q(
              `UPDATE sales SET status='payée', total=GREATEST(0, subtotal - reduction),
               paid_at=$1, paid_by_id=$2, paid_by_name=$3 WHERE id=$4`,
              [t, authed.id, authed.name, sale.id],
            )
          }
          await q(
            `UPDATE deliveries SET payment_confirmed_at=$1, payment_confirmed_by_id=$2, payment_confirmed_by_name=$3,
             status=CASE WHEN status='en_préparation' OR status='expédiée' OR status='en_transit' THEN 'livrée' ELSE status END,
             delivered_at=CASE WHEN delivered_at IS NULL OR delivered_at = '' THEN $1 ELSE delivered_at END,
             updated_at=$1 WHERE id=$4`,
            [t, authed.id, authed.name, delivery.id],
          )
          updatedSale = (
            await q<Record<string, unknown>>('SELECT * FROM sales WHERE id = $1', [delivery.sale_id])
          )[0]
        })
        return respond(200, {
          delivery: mapDelivery(
            (await sqlOne<Record<string, unknown>>('SELECT * FROM deliveries WHERE id = $1', [delivery.id]))!,
          ),
          sale: updatedSale ? mapSale(updatedSale) : undefined,
        })
      }
    }

    if (method === 'POST' && pathname === '/api/deliveries') {
      const deniedMod = requireModule(authed, roleAccess, '/livraisons')
      if (deniedMod) return withCors(deniedMod, origin, requestUrl)
      const deniedRole = denyRoles(authed, 'livreur')
      if (deniedRole) return withCors(deniedRole, origin, requestUrl)

      const body = (await readJsonBody(request)) as Record<string, unknown>
      const itemsInput = Array.isArray(body.items) ? body.items : []
      const saleItems: {
        productId: string
        productName: string
        quantity: number
        unitPrice: number
        lineTotal: number
      }[] = []
      let total = 0
      for (const line of itemsInput as { productId?: string; quantity?: number }[]) {
        const product = await sqlOne<Record<string, unknown>>('SELECT * FROM products WHERE id = $1', [
          line.productId,
        ])
        if (!product) return respond(400, { error: 'Produit introuvable.' })
        const qty = Number(line.quantity) || 0
        if (qty <= 0 || Number(product.quantity) < qty) {
          return respond(400, { error: 'Stock insuffisant.' })
        }
        const unitPrice = Number(product.price)
        const lineTotal = unitPrice * qty
        total += lineTotal
        saleItems.push({
          productId: String(product.id),
          productName: String(product.name),
          quantity: qty,
          unitPrice,
          lineTotal,
        })
      }
      const livreur = await sqlOne<Record<string, unknown>>('SELECT * FROM livreurs WHERE id = $1 AND active = 1', [
        body.carrierId,
      ])
      if (!livreur) return respond(400, { error: 'Livreur invalide ou inactif.' })

      const t = now()
      const dlvId = newId('dlv')
      await withTransaction(async (q) => {
        for (const item of saleItems) {
          const productRows = await q<Record<string, unknown>>('SELECT * FROM products WHERE id = $1', [
            item.productId,
          ])
          const product = productRows[0]!
          const prev = Number(product.quantity)
          const nextQty = prev - item.quantity
          await q('UPDATE products SET quantity = $1, updated_at = $2 WHERE id = $3', [nextQty, t, item.productId])
          await q(
            `INSERT INTO movements (id, product_id, type, quantity, previous_quantity, new_quantity, note, related_delivery_id, created_at)
             VALUES ($1, $2, 'livraison', $3, $4, $5, $6, $7, $8)`,
            [newId('mov'), item.productId, item.quantity, prev, nextQty, `Livraison`, dlvId, t],
          )
        }
        await q(
          `INSERT INTO deliveries (id, customer_name, customer_phone, address, city, items_json, delivery_fee, total, status,
            tracking_code, carrier_id, carrier, note, created_by_id, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, 0, $7, 'en_préparation', $8, $9, $10, $11, $12, $13, $14)`,
          [
            dlvId,
            String(body.customerName || '').trim(),
            String(body.customerPhone || '').trim(),
            String(body.address || '').trim(),
            String(body.city || '').trim(),
            JSON.stringify(saleItems),
            total,
            trackingCode(),
            livreur.id,
            livreur.name,
            typeof body.note === 'string' ? body.note.trim() || null : null,
            authed.id,
            t,
            t,
          ],
        )
      })
      return respond(200, {
        delivery: mapDelivery(
          (await sqlOne<Record<string, unknown>>('SELECT * FROM deliveries WHERE id = $1', [dlvId]))!,
        ),
      })
    }

    // ——— Livreurs ———
    if (method === 'GET' && pathname === '/api/livreurs') {
      const denied = requireModule(authed, roleAccess, '/livreurs', '/ventes', '/livraisons')
      if (denied) return withCors(denied, origin, requestUrl)
      // List never returns ID docs / national ID / emergency PII / photos.
      const rows = await sql<Record<string, unknown>>('SELECT * FROM livreurs ORDER BY name')
      return respond(200, {
        livreurs: rows.map((r) => mapLivreurSummary(r)),
      })
    }

    if (method === 'POST' && pathname === '/api/livreurs') {
      // Same bar as GET :id — full PII write/readback is admin/superadmin only.
      const denied = requireRoles(authed, 'admin')
      if (denied) return withCors(denied, origin, requestUrl)
      const p = (await readJsonBody(request)) as Record<string, unknown>
      const t = now()
      const row = {
        id: newId('liv'),
        name: String(p.name || '').trim(),
        birth_date: String(p.birthDate || ''),
        residence: String(p.residence || ''),
        contact1: String(p.contact1 || ''),
        contact2: String(p.contact2 || ''),
        id_number: String(p.idNumber || ''),
        license_number: String(p.licenseNumber || ''),
        id_photo_recto: clipPhotoField(p.idPhotoRecto),
        id_photo_verso: clipPhotoField(p.idPhotoVerso),
        license_photo_recto: clipPhotoField(p.licensePhotoRecto),
        license_photo_verso: clipPhotoField(p.licensePhotoVerso),
        activity_start_date: String(p.activityStartDate || ''),
        emergency_contact_name: String(p.emergencyContactName || ''),
        emergency_contact_phone: String(p.emergencyContactPhone || ''),
        note: p.note || null,
        active: p.active === false ? 0 : 1,
        created_at: t,
        updated_at: t,
      }
      await sql(
        `INSERT INTO livreurs (id, name, birth_date, residence, contact1, contact2, id_number, license_number,
          id_photo_recto, id_photo_verso, license_photo_recto, license_photo_verso, activity_start_date,
          emergency_contact_name, emergency_contact_phone, note, active, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)`,
        [
          row.id,
          row.name,
          row.birth_date,
          row.residence,
          row.contact1,
          row.contact2,
          row.id_number,
          row.license_number,
          row.id_photo_recto,
          row.id_photo_verso,
          row.license_photo_recto,
          row.license_photo_verso,
          row.activity_start_date,
          row.emergency_contact_name,
          row.emergency_contact_phone,
          row.note,
          row.active,
          row.created_at,
          row.updated_at,
        ],
      )
      return respond(200, { livreur: mapLivreur(row) })
    }

    {
      const params = matchPath(pathname, '/api/livreurs/:id')
      if (params && method === 'GET') {
        // Full PII only for admin / superadmin (not every /livreurs module holder).
        const denied = requireRoles(authed, 'admin')
        if (denied) return withCors(denied, origin, requestUrl)
        const row = await sqlOne<Record<string, unknown>>('SELECT * FROM livreurs WHERE id = $1', [
          params.id,
        ])
        if (!row) return respond(404, { error: 'Livreur introuvable.' })
        return respond(200, { livreur: mapLivreur(row) })
      }
      if (params && method === 'PATCH') {
        const denied = requireRoles(authed, 'admin')
        if (denied) return withCors(denied, origin, requestUrl)
        const existing = await sqlOne<Record<string, unknown>>('SELECT * FROM livreurs WHERE id = $1', [params.id])
        if (!existing) return respond(404, { error: 'Livreur introuvable.' })
        const p = (await readJsonBody(request)) as Record<string, unknown>
        const t = now()
        const next: Record<string, unknown> = {
          ...existing,
          name: p.name !== undefined ? String(p.name).trim() : existing.name,
          birth_date: p.birthDate !== undefined ? String(p.birthDate) : existing.birth_date,
          residence: p.residence !== undefined ? String(p.residence) : existing.residence,
          contact1: p.contact1 !== undefined ? String(p.contact1) : existing.contact1,
          contact2: p.contact2 !== undefined ? String(p.contact2) : existing.contact2,
          id_number: p.idNumber !== undefined ? String(p.idNumber) : existing.id_number,
          license_number: p.licenseNumber !== undefined ? String(p.licenseNumber) : existing.license_number,
          id_photo_recto:
            p.idPhotoRecto !== undefined ? clipPhotoField(p.idPhotoRecto) : existing.id_photo_recto,
          id_photo_verso:
            p.idPhotoVerso !== undefined ? clipPhotoField(p.idPhotoVerso) : existing.id_photo_verso,
          license_photo_recto:
            p.licensePhotoRecto !== undefined
              ? clipPhotoField(p.licensePhotoRecto)
              : existing.license_photo_recto,
          license_photo_verso:
            p.licensePhotoVerso !== undefined
              ? clipPhotoField(p.licensePhotoVerso)
              : existing.license_photo_verso,
          activity_start_date:
            p.activityStartDate !== undefined ? String(p.activityStartDate) : existing.activity_start_date,
          emergency_contact_name:
            p.emergencyContactName !== undefined
              ? String(p.emergencyContactName)
              : existing.emergency_contact_name,
          emergency_contact_phone:
            p.emergencyContactPhone !== undefined
              ? String(p.emergencyContactPhone)
              : existing.emergency_contact_phone,
          note: p.note !== undefined ? p.note : existing.note,
          active: p.active !== undefined ? (p.active ? 1 : 0) : existing.active,
          updated_at: t,
        }
        await sql(
          `UPDATE livreurs SET name=$1, birth_date=$2, residence=$3, contact1=$4, contact2=$5,
           id_number=$6, license_number=$7, id_photo_recto=$8, id_photo_verso=$9,
           license_photo_recto=$10, license_photo_verso=$11,
           activity_start_date=$12, emergency_contact_name=$13,
           emergency_contact_phone=$14, note=$15, active=$16, updated_at=$17 WHERE id=$18`,
          [
            next.name,
            next.birth_date,
            next.residence,
            next.contact1,
            next.contact2,
            next.id_number,
            next.license_number,
            next.id_photo_recto,
            next.id_photo_verso,
            next.license_photo_recto,
            next.license_photo_verso,
            next.activity_start_date,
            next.emergency_contact_name,
            next.emergency_contact_phone,
            next.note,
            next.active,
            next.updated_at,
            next.id,
          ],
        )
        return respond(200, { livreur: mapLivreur(next) })
      }
      if (params && method === 'DELETE') {
        const denied = requireRoles(authed, 'admin')
        if (denied) return withCors(denied, origin, requestUrl)
        await sql('DELETE FROM livreurs WHERE id = $1', [params.id])
        return respond(200, { ok: true })
      }
    }

    // ——— Password reset requests (admin / superadmin) ———
    if (method === 'GET' && pathname === '/api/password-resets') {
      const denied = requireRoles(authed, 'admin')
      if (denied) return withCors(denied, origin, requestUrl)
      const cutoff = new Date(Date.now() - PASSWORD_RESET_TTL_MS).toISOString()
      await sql(
        `UPDATE password_resets SET status = 'rejected', resolved_at = $1, resolved_by = 'system'
         WHERE status = 'pending' AND created_at < $2`,
        [now(), cutoff],
      )
      // Gérants never see Super Admin reset requests — those are Super-Admin-only.
      const rows = await sql<{
        id: string
        user_id: string
        username: string
        status: string
        created_at: string
        name: string
        role: string
      }>(
        authed.role === 'superadmin'
          ? `SELECT r.id, r.user_id, r.username, r.status, r.created_at, u.name, u.role
             FROM password_resets r
             JOIN users u ON u.id = r.user_id
             WHERE r.status = 'pending'
             ORDER BY r.created_at ASC`
          : `SELECT r.id, r.user_id, r.username, r.status, r.created_at, u.name, u.role
             FROM password_resets r
             JOIN users u ON u.id = r.user_id
             WHERE r.status = 'pending' AND u.role <> 'superadmin'
             ORDER BY r.created_at ASC`,
      )
      return respond(200, {
        resets: rows.map((r) => ({
          id: r.id,
          userId: r.user_id,
          username: r.username,
          name: r.name,
          role: r.role,
          createdAt: r.created_at,
        })),
      })
    }

    {
      const approveParams = matchPath(pathname, '/api/password-resets/:id/approve')
      if (approveParams && method === 'POST') {
        const denied = requireRoles(authed, 'admin')
        if (denied) return withCors(denied, origin, requestUrl)
        const row = await sqlOne<{
          id: string
          user_id: string
          password_hash: string
          status: string
          created_at: string
        }>('SELECT * FROM password_resets WHERE id = $1', [approveParams.id])
        if (!row || row.status !== 'pending') {
          return respond(404, { error: 'Demande introuvable ou déjà traitée.' })
        }
        if (new Date(row.created_at).getTime() < Date.now() - PASSWORD_RESET_TTL_MS) {
          await sql(
            `UPDATE password_resets SET status = 'rejected', resolved_at = $1, resolved_by = 'system' WHERE id = $2`,
            [now(), row.id],
          )
          return respond(400, { error: 'Cette demande a expiré. L’utilisateur doit en refaire une.' })
        }
        const target = await sqlOne<{ id: string; role: string; active: number }>(
          'SELECT id, role, active FROM users WHERE id = $1',
          [row.user_id],
        )
        if (!target || Number(target.active) !== 1) {
          return respond(404, { error: 'Utilisateur introuvable ou inactif.' })
        }
        // Hard gate: approving a Super Admin reset requires requireRoles(..., 'superadmin').
        // A gérant (admin) fails this check and cannot take over the direction account.
        if (target.role === 'superadmin') {
          const superOnly = requireRoles(authed, 'superadmin')
          if (superOnly) {
            return withCors(
              json(403, {
                error: 'Seul un Super Admin peut valider la réinitialisation d’un Super Admin.',
              }),
              origin,
              requestUrl,
            )
          }
        }
        const t = now()
        await withTransaction(async (q) => {
          await q('UPDATE users SET password = $1, updated_at = $2 WHERE id = $3', [
            row.password_hash,
            t,
            target.id,
          ])
          await q('DELETE FROM sessions WHERE user_id = $1', [target.id])
          await q(
            `UPDATE password_resets SET status = 'approved', resolved_at = $1, resolved_by = $2 WHERE id = $3`,
            [t, authed.id, row.id],
          )
          await q(
            `UPDATE password_resets SET status = 'rejected', resolved_at = $1, resolved_by = $2
             WHERE user_id = $3 AND status = 'pending' AND id <> $4`,
            [t, authed.id, target.id, row.id],
          )
        })
        return respond(200, { ok: true })
      }
    }

    {
      const rejectParams = matchPath(pathname, '/api/password-resets/:id/reject')
      if (rejectParams && method === 'POST') {
        const denied = requireRoles(authed, 'admin')
        if (denied) return withCors(denied, origin, requestUrl)
        const row = await sqlOne<{ id: string; user_id: string; status: string }>(
          'SELECT id, user_id, status FROM password_resets WHERE id = $1',
          [rejectParams.id],
        )
        if (!row || row.status !== 'pending') {
          return respond(404, { error: 'Demande introuvable ou déjà traitée.' })
        }
        const target = await sqlOne<{ role: string }>('SELECT role FROM users WHERE id = $1', [row.user_id])
        if (target?.role === 'superadmin') {
          const superOnly = requireRoles(authed, 'superadmin')
          if (superOnly) {
            return withCors(
              json(403, {
                error: 'Seul un Super Admin peut refuser la réinitialisation d’un Super Admin.',
              }),
              origin,
              requestUrl,
            )
          }
        }
        await sql(
          `UPDATE password_resets SET status = 'rejected', resolved_at = $1, resolved_by = $2 WHERE id = $3`,
          [now(), authed.id, row.id],
        )
        return respond(200, { ok: true })
      }
    }

    // ——— Full data export (admin / superadmin) — no password hashes, no ID photo blobs ———
    if (method === 'GET' && pathname === '/api/export') {
      const denied = requireRoles(authed, 'admin')
      if (denied) return withCors(denied, origin, requestUrl)
      const [
        products,
        sales,
        deliveries,
        movements,
        livreurs,
        users,
        roleAccessRows,
        pendingResets,
      ] = await Promise.all([
        sql<Record<string, unknown>>('SELECT * FROM products ORDER BY name'),
        sql<Record<string, unknown>>('SELECT * FROM sales ORDER BY created_at'),
        sql<Record<string, unknown>>('SELECT * FROM deliveries ORDER BY created_at'),
        sql<Record<string, unknown>>('SELECT * FROM movements ORDER BY created_at'),
        sql<Record<string, unknown>>('SELECT * FROM livreurs ORDER BY name'),
        sql<Record<string, unknown>>('SELECT * FROM users ORDER BY name'),
        sql<{ role: string; route: string }>('SELECT role, route FROM role_access ORDER BY role, route'),
        sql<{ id: string; user_id: string; username: string; status: string; created_at: string }>(
          `SELECT id, user_id, username, status, created_at FROM password_resets
           WHERE status = 'pending' ORDER BY created_at`,
        ).catch(() => [] as { id: string; user_id: string; username: string; status: string; created_at: string }[]),
      ])
      const payload = {
        exportedAt: now(),
        exportedBy: { id: authed.id, username: authed.username, role: authed.role },
        products: products.map(mapProduct),
        sales: sales.map(mapSale),
        deliveries: deliveries.map(mapDelivery),
        movements: movements.map(mapMovement),
        livreurs: livreurs.map((r) => {
          const full = mapLivreur(r)
          return {
            ...full,
            idPhotoRecto: full.idPhotoRecto ? '[omitted]' : undefined,
            idPhotoVerso: full.idPhotoVerso ? '[omitted]' : undefined,
            licensePhotoRecto: full.licensePhotoRecto ? '[omitted]' : undefined,
            licensePhotoVerso: full.licensePhotoVerso ? '[omitted]' : undefined,
            hasIdPhotoRecto: Boolean(full.idPhotoRecto),
            hasIdPhotoVerso: Boolean(full.idPhotoVerso),
            hasLicensePhotoRecto: Boolean(full.licensePhotoRecto),
            hasLicensePhotoVerso: Boolean(full.licensePhotoVerso),
          }
        }),
        users: users.map(mapUser),
        roleAccess: roleAccessRows,
        passwordResetsPending: pendingResets.map((r) => ({
          id: r.id,
          userId: r.user_id,
          username: r.username,
          status: r.status,
          createdAt: r.created_at,
        })),
      }
      const headers = new Headers()
      securityHeaders(headers, origin, requestUrl)
      headers.set('Content-Type', 'application/json; charset=utf-8')
      headers.set(
        'Content-Disposition',
        `attachment; filename="eclat-plus-export-${new Date().toISOString().slice(0, 10)}.json"`,
      )
      return new Response(JSON.stringify(payload, null, 2), { status: 200, headers })
    }

    // ——— Users ———
    if (method === 'GET' && pathname === '/api/users') {
      const denied = requireRoles(authed, 'admin')
      if (denied) return withCors(denied, origin, requestUrl)
      const users = (await sql<Record<string, unknown>>('SELECT * FROM users ORDER BY name')).map(mapUser)
      return respond(200, { users, roleAccess })
    }

    if (method === 'POST' && pathname === '/api/users') {
      const denied = requireRoles(authed, 'admin')
      if (denied) return withCors(denied, origin, requestUrl)
      const p = (await readJsonBody(request)) as Record<string, unknown>
      if (p.role === 'superadmin' && authed.role !== 'superadmin') {
        return respond(403, { error: 'Seul un Super Admin peut créer un Super Admin.' })
      }
      if (p.role === 'livreur' && !p.livreurId) {
        return respond(400, { error: 'Sélectionnez la fiche livreur liée.' })
      }
      const plain = String(p.password || '')
      if (!plain) return respond(400, { error: 'Mot de passe requis.' })
      const policyError = validatePasswordPolicy(plain)
      if (policyError) return respond(400, { error: policyError })
      const t = now()
      const row = {
        id: newId('usr'),
        name: String(p.name || '').trim(),
        username: String(p.username || '')
          .trim()
          .toLowerCase(),
        password: hashPassword(plain),
        role: String(p.role || 'vendeur'),
        livreur_id: p.role === 'livreur' ? p.livreurId : null,
        active: p.active === false ? 0 : 1,
        created_at: t,
        updated_at: t,
      }
      try {
        await sql(
          `INSERT INTO users (id, name, username, password, role, livreur_id, active, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [
            row.id,
            row.name,
            row.username,
            row.password,
            row.role,
            row.livreur_id,
            row.active,
            row.created_at,
            row.updated_at,
          ],
        )
      } catch {
        return respond(400, { error: 'Cet identifiant existe déjà.' })
      }
      return respond(200, { user: mapUser(row) })
    }

    {
      const params = matchPath(pathname, '/api/users/:id')
      if (params && method === 'PATCH') {
        const denied = requireRoles(authed, 'admin')
        if (denied) return withCors(denied, origin, requestUrl)
        const existing = await sqlOne<Record<string, unknown>>('SELECT * FROM users WHERE id = $1', [params.id])
        if (!existing) return respond(404, { error: 'Utilisateur introuvable.' })
        if (existing.role === 'superadmin' && authed.role !== 'superadmin') {
          return respond(403, { error: 'Seul un Super Admin peut modifier un Super Admin.' })
        }
        const p = (await readJsonBody(request)) as Record<string, unknown>
        const nextRole = p.role ?? existing.role
        if (nextRole === 'superadmin' && authed.role !== 'superadmin') {
          return respond(403, { error: 'Seul un Super Admin peut attribuer ce rôle.' })
        }
        if (existing.role === 'superadmin' && nextRole !== 'superadmin' && authed.role === 'superadmin') {
          // Allow self-guard: never leave zero superadmins via accidental demotion of last one.
          const count = Number(
            (await sqlOne<{ c: string | number }>(
              `SELECT COUNT(*)::int AS c FROM users WHERE role = 'superadmin' AND active = 1`,
            ))?.c || 0,
          )
          if (count <= 1) {
            return respond(400, { error: 'Impossible de rétrograder le dernier Super Admin.' })
          }
        }
        if (p.password) {
          const policyError = validatePasswordPolicy(String(p.password))
          if (policyError) return respond(400, { error: policyError })
        }
        const t = now()
        const passwordChanged = Boolean(p.password)
        const next: Record<string, unknown> = {
          ...existing,
          name: p.name !== undefined ? String(p.name).trim() : existing.name,
          username:
            p.username !== undefined ? String(p.username).trim().toLowerCase() : existing.username,
          password: passwordChanged ? hashPassword(String(p.password)) : existing.password,
          role: nextRole,
          livreur_id: nextRole === 'livreur' ? p.livreurId || existing.livreur_id : null,
          active: p.active !== undefined ? (p.active ? 1 : 0) : existing.active,
          updated_at: t,
        }
        await sql(
          `UPDATE users SET name=$1, username=$2, password=$3, role=$4, livreur_id=$5,
           active=$6, updated_at=$7 WHERE id=$8`,
          [
            next.name,
            next.username,
            next.password,
            next.role,
            next.livreur_id,
            next.active,
            next.updated_at,
            next.id,
          ],
        )
        // Keep linked livreur fiche aligned when approving a pending livreur account.
        if (next.livreur_id && Number(next.active) === 1 && Number(existing.active) === 0) {
          await sql('UPDATE livreurs SET active = 1, updated_at = $1 WHERE id = $2', [t, next.livreur_id])
        }
        if (passwordChanged) {
          await sql('DELETE FROM sessions WHERE user_id = $1', [next.id])
        }
        return respond(200, { user: mapUser(next) })
      }
      if (params && method === 'DELETE') {
        const denied = requireRoles(authed, 'admin')
        if (denied) return withCors(denied, origin, requestUrl)
        if (authed.id === params.id) {
          return respond(400, { error: 'Vous ne pouvez pas supprimer votre propre compte.' })
        }
        const target = await sqlOne<Record<string, unknown>>('SELECT id, role FROM users WHERE id = $1', [
          params.id,
        ])
        if (!target) return respond(404, { error: 'Utilisateur introuvable.' })
        if (target.role === 'superadmin' && authed.role !== 'superadmin') {
          return respond(403, { error: 'Seul un Super Admin peut supprimer un Super Admin.' })
        }
        if (target.role === 'superadmin') {
          const count = Number(
            (await sqlOne<{ c: string | number }>(
              `SELECT COUNT(*)::int AS c FROM users WHERE role = 'superadmin' AND active = 1`,
            ))?.c || 0,
          )
          if (count <= 1) {
            return respond(400, { error: 'Impossible de supprimer le dernier Super Admin.' })
          }
        }
        await sql('DELETE FROM sessions WHERE user_id = $1', [params.id])
        await sql('DELETE FROM users WHERE id = $1', [params.id])
        return respond(200, { ok: true })
      }
    }

    // ——— Role access ———
    if (method === 'PUT' && pathname === '/api/role-access') {
      const denied = requireRoles(authed, 'admin')
      if (denied) return withCors(denied, origin, requestUrl)
      const body = (await readJsonBody(request)) as Record<string, unknown>
      const roleKey = String(body.role || '')
      const routeKey = String(body.route || '')
      const on = Boolean(body.enabled)
      const err = canToggleRoleModule(roleKey, routeKey, on)
      if (err) return respond(400, { error: err })
      if (on) {
        await sql('INSERT INTO role_access (role, route) VALUES ($1, $2) ON CONFLICT DO NOTHING', [
          roleKey,
          routeKey,
        ])
      } else {
        await sql('DELETE FROM role_access WHERE role = $1 AND route = $2', [roleKey, routeKey])
      }
      return respond(200, { roleAccess: await loadRoleAccess() })
    }

    if (method === 'POST' && pathname === '/api/role-access/apply-mode') {
      const denied = requireRoles(authed, 'admin')
      if (denied) return withCors(denied, origin, requestUrl)
      const body = (await readJsonBody(request)) as Record<string, unknown>
      const roleKey = String(body?.role || '')
      const modules = applyRoleModeModules(roleKey)
      if (!modules.length || roleKey === 'superadmin') {
        return respond(400, { error: 'Mode d’accès invalide.' })
      }
      await withTransaction(async (q) => {
        await q('DELETE FROM role_access WHERE role = $1', [roleKey])
        for (const route of modules) {
          await q('INSERT INTO role_access (role, route) VALUES ($1, $2)', [roleKey, route])
        }
      })
      return respond(200, { roleAccess: await loadRoleAccess() })
    }

    const financeResponse = await handleFinanceRequest({
      method,
      pathname,
      request,
      authed,
      respond,
      readJsonBody,
    })
    if (financeResponse) return withCors(financeResponse, origin, requestUrl)

    return respond(404, { error: 'Not found.' })
  } catch (error) {
    const status = (error as { status?: number })?.status
    const message = (error as { message?: string })?.message
    if (status === 413) {
      return respond(413, { error: message || 'Payload trop volumineux.' })
    }
    if (status === 400) {
      return respond(400, { error: message || 'Requête invalide.' })
    }
    console.error('API error', error)
    return respond(500, { error: 'Erreur serveur.' })
  }
}

function withCors(response: Response, origin: string | null, requestUrl: string): Response {
  const headers = new Headers(response.headers)
  securityHeaders(headers, origin, requestUrl)
  return new Response(response.body, { status: response.status, headers })
}
