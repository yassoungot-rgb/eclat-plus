import cors from 'cors'
import express from 'express'
import { randomBytes } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { bootstrapAdminFromEnv } from './bootstrap-admin.js'
import { db, migrate } from './db.js'
import { hashPassword, validatePasswordPolicy, verifyPassword } from './passwords.js'
import { applyRoleModeModules, canToggleRoleModule } from './role-modes.js'
import { scrubPlaintextPasswords, seedIfEmpty } from './seed.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PORT = Number(process.env.PORT || 3001)
const TOKEN_TTL_MS = 1000 * 60 * 60 * 12 // 12h
const DEFAULT_CORS_ORIGINS = [
  'http://127.0.0.1:5173',
  'http://localhost:5173',
  // Capacitor / WebView Android & iOS
  'capacitor://localhost',
  'https://localhost',
  'http://localhost',
  'ionic://localhost',
]

function configuredCorsOrigins(): string[] {
  return (process.env.CORS_ORIGINS || DEFAULT_CORS_ORIGINS.join(','))
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
}

function isAllowedCorsOrigin(origin: string | undefined, requestHost: string | undefined): boolean {
  if (!origin) return true // non-browser / same-origin without Origin
  if (configuredCorsOrigins().includes(origin)) return true
  if (!requestHost) return false
  try {
    return new URL(origin).host === requestHost
  } catch {
    return false
  }
}

migrate()
seedIfEmpty()
scrubPlaintextPasswords()
bootstrapAdminFromEnv()

const app = express()
app.disable('x-powered-by')
app.use((req, res, next) => {
  cors({
    origin(origin, cb) {
      // Allowlist + same-host Origin (published / Capacitor clients).
      const host = typeof req.headers.host === 'string' ? req.headers.host : undefined
      if (isAllowedCorsOrigin(origin, host)) return cb(null, true)
      return cb(null, false)
    },
    credentials: true,
  })(req, res, next)
})
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
  // cross-origin: APK Capacitor (https://localhost) peut consommer l’API publique.
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin')
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
  }
  // SPA + same-origin API; fonts are self-hosted (no third-party).
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; base-uri 'self'; frame-ancestors 'none'; object-src 'none'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; font-src 'self'; form-action 'self'",
  )
  next()
})
// Keep in line with Next API JSON body cap (photos are clipped separately).
app.use(express.json({ limit: '256kb' }))

// Never serve runtime DB / credentials paths as static files.
app.use(['/data', '/server', '/.runtime'], (_req, res) => {
  res.status(404).json({ error: 'Not found.' })
})

const loginAttempts = new Map<string, { count: number; resetAt: number }>()
const LOGIN_WINDOW_MS = 15 * 60 * 1000
const LOGIN_MAX = 20

function clientKey(req: express.Request) {
  return String(req.ip || req.socket.remoteAddress || 'unknown')
}

function rateLimitLogin(req: express.Request, res: express.Response): boolean {
  const key = clientKey(req)
  const nowMs = Date.now()
  const row = loginAttempts.get(key)
  if (!row || row.resetAt < nowMs) {
    loginAttempts.set(key, { count: 1, resetAt: nowMs + LOGIN_WINDOW_MS })
    return true
  }
  row.count += 1
  if (row.count > LOGIN_MAX) {
    res.status(429).json({ error: 'Trop de tentatives. Réessayez plus tard.' })
    return false
  }
  return true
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

function nextSaleSequence() {
  const row = db.prepare('SELECT value FROM meta WHERE key = ?').get('sale_sequence') as
    | { value: string }
    | undefined
  const current = Math.max(1, Number(row?.value || 1))
  db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(
    'sale_sequence',
    String(current + 1),
  )
  return current
}

type AuthUser = {
  id: string
  name: string
  username: string
  role: string
  livreurId?: string | null
}

function getUserByToken(token: string | undefined): AuthUser | null {
  if (!token) return null
  const raw = token.replace(/^Bearer\s+/i, '')
  const session = db
    .prepare(
      `SELECT s.token, s.expires_at, u.id, u.name, u.username, u.role, u.livreur_id, u.active
       FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?`,
    )
    .get(raw) as
    | {
        expires_at: string
        id: string
        name: string
        username: string
        role: string
        livreur_id: string | null
        active: number
      }
    | undefined
  if (!session || !session.active) return null
  if (new Date(session.expires_at).getTime() < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(raw)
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

function auth(req: express.Request, res: express.Response, next: express.NextFunction) {
  const user = getUserByToken(req.headers.authorization)
  if (!user) return res.status(401).json({ error: 'Non authentifié.' })
  ;(req as express.Request & { user: AuthUser }).user = user
  next()
}

function reqUser(req: express.Request): AuthUser {
  return (req as express.Request & { user: AuthUser }).user
}

function roleHasModule(role: string, modulePath: string): boolean {
  if (role === 'superadmin') return true
  const routes = loadRoleAccess()[role] || []
  return routes.includes(modulePath)
}

/** Enforce UI module permissions on the API (role_access). */
function requireModule(...modulePaths: string[]) {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const user = reqUser(req)
    if (modulePaths.some((m) => roleHasModule(user.role, m))) return next()
    return res.status(403).json({ error: 'Accès refusé.' })
  }
}

function requireRoles(...roles: string[]) {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const user = reqUser(req)
    if (user.role === 'superadmin' || roles.includes(user.role)) return next()
    return res.status(403).json({ error: 'Accès refusé.' })
  }
}

function denyRoles(...roles: string[]) {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const user = reqUser(req)
    if (roles.includes(user.role)) return res.status(403).json({ error: 'Accès refusé.' })
    return next()
  }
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

/** Minimal livreur fields for picking a carrier (no ID docs / photos / emergency PII). */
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

function loadRoleAccess() {
  const rows = db.prepare('SELECT role, route FROM role_access').all() as { role: string; route: string }[]
  const out: Record<string, string[]> = {}
  for (const r of rows) {
    out[r.role] = out[r.role] || []
    out[r.role].push(r.route)
  }
  return out
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'eclat-plus-api' })
})

app.post('/api/auth/login', (req, res) => {
  if (!rateLimitLogin(req, res)) return
  const username = String(req.body?.username || '')
    .trim()
    .toLowerCase()
  const password = String(req.body?.password || '')
  const userCount = (db.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }).c
  if (userCount === 0) {
    return res.status(503).json({
      error: 'Service temporairement indisponible. Réessayez plus tard.',
    })
  }
  const user = db
    .prepare('SELECT * FROM users WHERE lower(username) = ? AND active = 1')
    .get(username) as Record<string, unknown> | undefined
  const stored = user ? String(user.password || '') : ''
  if (!user || !verifyPassword(password, stored)) {
    return res.status(401).json({ error: 'Identifiant ou mot de passe incorrect.' })
  }
  const token = randomBytes(32).toString('hex')
  const t = now()
  const expires = new Date(Date.now() + TOKEN_TTL_MS).toISOString()
  db.prepare('INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').run(
    token,
    user.id,
    t,
    expires,
  )
  res.json({
    token,
    user: {
      id: user.id,
      name: user.name,
      username: user.username,
      role: user.role,
      livreurId: user.livreur_id || undefined,
    },
  })
})

app.post('/api/auth/logout', auth, (req, res) => {
  const raw = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '')
  db.prepare('DELETE FROM sessions WHERE token = ?').run(raw)
  res.json({ ok: true })
})

app.get('/api/auth/me', auth, (req, res) => {
  const user = (req as express.Request & { user: AuthUser }).user
  res.json({ user, roleAccess: loadRoleAccess() })
})

/** Metadata only — no business datasets (those use requireModule GET routes below). */
app.get('/api/bootstrap', auth, (req, res) => {
  const user = reqUser(req)
  res.json({
    data: { products: [], sales: [], deliveries: [], movements: [], livreurs: [], version: 8 },
    users: [],
    roleAccess: loadRoleAccess(),
    modules: {
      stock: roleHasModule(user.role, '/stock'),
      ventes: roleHasModule(user.role, '/ventes'),
      livraisons: roleHasModule(user.role, '/livraisons'),
      livreurs: roleHasModule(user.role, '/livreurs'),
      rapports: roleHasModule(user.role, '/rapports'),
      utilisateurs: roleHasModule(user.role, '/utilisateurs') || user.role === 'admin',
    },
  })
})

/** Change marker for live ventes/livraisons refresh across sessions. */
app.get(
  '/api/sync',
  auth,
  requireModule('/ventes', '/livraisons', '/rapports', '/stock'),
  (_req, res) => {
    const deliveries = db
      .prepare(`SELECT COUNT(*) AS c, COALESCE(MAX(updated_at), '') AS t FROM deliveries`)
      .get() as { c: number; t: string }
    const sales = db
      .prepare(
        `SELECT COUNT(*) AS c,
                COALESCE(MAX(COALESCE(cancelled_at, paid_at, created_at)), '') AS t
         FROM sales`,
      )
      .get() as { c: number; t: string }
    const products = db
      .prepare(`SELECT COUNT(*) AS c, COALESCE(MAX(updated_at), '') AS t FROM products`)
      .get() as { c: number; t: string }
    const movements = db
      .prepare(`SELECT COUNT(*) AS c, COALESCE(MAX(created_at), '') AS t FROM movements`)
      .get() as { c: number; t: string }
    const revision = [
      `d:${deliveries?.c ?? 0}:${deliveries?.t || ''}`,
      `s:${sales?.c ?? 0}:${sales?.t || ''}`,
      `p:${products?.c ?? 0}:${products?.t || ''}`,
      `m:${movements?.c ?? 0}:${movements?.t || ''}`,
    ].join('|')
    res.json({ revision })
  },
)

app.get('/api/products', auth, requireModule('/stock', '/ventes', '/rapports'), (req, res) => {
  const user = reqUser(req)
  const includeCost =
    user.role === 'superadmin' ||
    user.role === 'admin' ||
    user.role === 'magasinier' ||
    (user.role !== 'vendeur' && user.role !== 'livreur' && roleHasModule(user.role, '/stock'))
  const products = (db.prepare('SELECT * FROM products ORDER BY name').all() as Record<string, unknown>[]).map(
    (r) => mapProductForRole(r, includeCost),
  )
  res.json({ products })
})

app.get('/api/sales', auth, requireModule('/ventes', '/rapports'), (req, res) => {
  const user = reqUser(req)
  const canSeeAll = user.role === 'admin' || user.role === 'superadmin'
  const rows = (
    canSeeAll
      ? (db.prepare('SELECT * FROM sales ORDER BY created_at DESC').all() as Record<string, unknown>[])
      : (db
          .prepare('SELECT * FROM sales WHERE seller_id = ? ORDER BY created_at DESC')
          .all(user.id) as Record<string, unknown>[])
  )
  res.json({ sales: rows.map(mapSale) })
})

app.get('/api/movements', auth, requireModule('/stock', '/rapports'), (req, res) => {
  const user = reqUser(req)
  const canSeeAll =
    user.role === 'admin' || user.role === 'superadmin' || user.role === 'magasinier'
  const rows = (
    canSeeAll
      ? (db.prepare('SELECT * FROM movements ORDER BY created_at DESC').all() as Record<string, unknown>[])
      : (db
          .prepare(
            `SELECT m.* FROM movements m
             INNER JOIN sales s ON s.id = m.related_sale_id
             WHERE s.seller_id = ?
             ORDER BY m.created_at DESC`,
          )
          .all(user.id) as Record<string, unknown>[])
  )
  res.json({ movements: rows.map(mapMovement) })
})

function loadDeliveriesForViewer(user: { id: string; role: string; livreurId?: string | null }) {
  if (user.role === 'livreur') {
    if (!user.livreurId) return { deliveries: [] as ReturnType<typeof mapDelivery>[] }
    const rows = db
      .prepare('SELECT * FROM deliveries WHERE carrier_id = ? ORDER BY created_at DESC')
      .all(user.livreurId) as Record<string, unknown>[]
    return { deliveries: rows.map(mapDelivery) }
  }
  if (user.role === 'admin' || user.role === 'superadmin') {
    const rows = db.prepare('SELECT * FROM deliveries ORDER BY created_at DESC').all() as Record<
      string,
      unknown
    >[]
    return { deliveries: rows.map(mapDelivery) }
  }
  // Caisse / other staff: deliveries tied to their sales only — without phone/street.
  const rows = db
    .prepare(
      `SELECT d.* FROM deliveries d
       LEFT JOIN sales s ON s.id = d.sale_id
       WHERE s.seller_id = ?
       ORDER BY d.created_at DESC`,
    )
    .all(user.id) as Record<string, unknown>[]
  return { deliveries: rows.map(mapDeliveryLimited) }
}

app.get('/api/deliveries', auth, requireModule('/livraisons'), (req, res) => {
  res.json(loadDeliveriesForViewer(reqUser(req)))
})

app.post('/api/products', auth, requireModule('/stock'), (req, res) => {
  const t = now()
  const p = req.body || {}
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
  db.prepare(
    `INSERT INTO products (id, name, brand, category, sku, price, cost, quantity, low_stock_threshold, unit, created_at, updated_at)
     VALUES (@id, @name, @brand, @category, @sku, @price, @cost, @quantity, @low_stock_threshold, @unit, @created_at, @updated_at)`,
  ).run(row)
  if (row.quantity > 0) {
    db.prepare(
      `INSERT INTO movements (id, product_id, type, quantity, previous_quantity, new_quantity, note, created_at)
       VALUES (?, ?, 'entrée', ?, 0, ?, 'Stock initial', ?)`,
    ).run(newId('mov'), row.id, row.quantity, row.quantity, t)
  }
  res.json({ product: mapProduct(row) })
})

app.patch('/api/products/:id', auth, requireModule('/stock'), (req, res) => {
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id) as
    | Record<string, unknown>
    | undefined
  if (!existing) return res.status(404).json({ error: 'Produit introuvable.' })
  const p = req.body || {}
  const t = now()
  const next = {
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
  db.prepare(
    `UPDATE products SET name=@name, brand=@brand, category=@category, sku=@sku, price=@price, cost=@cost,
     low_stock_threshold=@low_stock_threshold, unit=@unit, updated_at=@updated_at WHERE id=@id`,
  ).run(next)
  res.json({ product: mapProduct(next) })
})

app.delete('/api/products/:id', auth, requireModule('/stock'), (req, res) => {
  db.prepare('DELETE FROM products WHERE id = ?').run(req.params.id)
  res.json({ ok: true })
})

app.post('/api/products/:id/adjust', auth, requireModule('/stock'), (req, res) => {
  const product = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id) as
    | Record<string, unknown>
    | undefined
  if (!product) return res.status(404).json({ error: 'Produit introuvable.' })
  const delta = Number(req.body?.delta) || 0
  const note = String(req.body?.note || '').trim() || undefined
  const prev = Number(product.quantity)
  const nextQty = prev + delta
  if (nextQty < 0) return res.status(400).json({ error: 'Stock insuffisant.' })
  const t = now()
  db.prepare('UPDATE products SET quantity = ?, updated_at = ? WHERE id = ?').run(nextQty, t, product.id)
  db.prepare(
    `INSERT INTO movements (id, product_id, type, quantity, previous_quantity, new_quantity, note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(newId('mov'), product.id, delta >= 0 ? 'entrée' : 'sortie', Math.abs(delta), prev, nextQty, note, t)
  res.json({ ok: true })
})

app.post('/api/sales', auth, requireModule('/ventes'), (req, res) => {
  const user = reqUser(req)
  const body = req.body || {}
  const itemsInput = Array.isArray(body.items) ? body.items : []
  if (!itemsInput.length) return res.status(400).json({ error: 'Ajoutez au moins un article.' })

  const saleItems: {
    productId: string
    productName: string
    quantity: number
    unitPrice: number
    lineTotal: number
  }[] = []
  let subtotal = 0
  for (const line of itemsInput) {
    const product = db.prepare('SELECT * FROM products WHERE id = ?').get(line.productId) as
      | Record<string, unknown>
      | undefined
    if (!product) return res.status(400).json({ error: 'Produit introuvable.' })
    const qty = Number(line.quantity) || 0
    if (qty <= 0) return res.status(400).json({ error: 'Quantité invalide.' })
    if (Number(product.quantity) < qty) {
      return res.status(400).json({ error: `Stock insuffisant pour ${product.name}.` })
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
    return res.status(400).json({ error: 'La réduction ne peut pas dépasser le total des articles.' })
  }

  const createDelivery = body.createDelivery
  let deliveryFee = 0
  let carrierId: string | undefined
  let carrierName: string | undefined
  if (createDelivery) {
    deliveryFee = Math.max(0, Math.round(Number(createDelivery.deliveryFee) || 0))
    const livreur = db
      .prepare('SELECT * FROM livreurs WHERE id = ? AND active = 1')
      .get(createDelivery.carrierId) as Record<string, unknown> | undefined
    if (!livreur) return res.status(400).json({ error: 'Livreur invalide ou inactif.' })
    carrierId = String(livreur.id)
    carrierName = String(livreur.name)
  }

  const total = Math.max(0, subtotal - reduction) + deliveryFee
  const withDelivery = Boolean(createDelivery)
  const t = now()
  const saleId = formatSaleNumber(nextSaleSequence())
  const status = withDelivery ? 'en_attente' : 'payée'

  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO sales (id, items_json, subtotal, reduction, delivery_fee, total, payment_method, status, with_delivery,
        customer_name, note, seller_id, seller_name, created_at, paid_at, paid_by_id, paid_by_name)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      saleId,
      JSON.stringify(saleItems),
      subtotal,
      reduction,
      deliveryFee,
      total,
      body.paymentMethod || 'espèces',
      status,
      withDelivery ? 1 : 0,
      body.customerName?.trim() || null,
      body.note?.trim() || null,
      user.id,
      user.name,
      t,
      withDelivery ? null : t,
      withDelivery ? null : user.id,
      withDelivery ? null : user.name,
    )

    for (const item of saleItems) {
      const product = db.prepare('SELECT * FROM products WHERE id = ?').get(item.productId) as Record<
        string,
        unknown
      >
      const prev = Number(product.quantity)
      const nextQty = prev - item.quantity
      db.prepare('UPDATE products SET quantity = ?, updated_at = ? WHERE id = ?').run(nextQty, t, item.productId)
      db.prepare(
        `INSERT INTO movements (id, product_id, type, quantity, previous_quantity, new_quantity, note, related_sale_id, created_at)
         VALUES (?, ?, 'vente', ?, ?, ?, ?, ?, ?)`,
      ).run(newId('mov'), item.productId, item.quantity, prev, nextQty, `Vente ${saleId}`, saleId, t)
    }

    if (createDelivery && carrierId) {
      const dlvId = newId('dlv')
      db.prepare(
        `INSERT INTO deliveries (id, customer_name, customer_phone, address, city, items_json, delivery_fee, total, status,
          tracking_code, carrier_id, carrier, sale_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'en_préparation', ?, ?, ?, ?, ?, ?)`,
      ).run(
        dlvId,
        body.customerName?.trim() || 'Client',
        String(createDelivery.customerPhone || '').trim(),
        String(createDelivery.address || '').trim(),
        String(createDelivery.city || '').trim(),
        JSON.stringify(saleItems),
        deliveryFee,
        total,
        trackingCode(),
        carrierId,
        carrierName,
        saleId,
        t,
        t,
      )
    }
  })
  tx()

  const sale = mapSale(db.prepare('SELECT * FROM sales WHERE id = ?').get(saleId) as Record<string, unknown>)
  res.json({ sale })
})

app.patch('/api/sales/:id', auth, requireRoles('admin'), requireModule('/ventes'), (req, res) => {
  const sale = db.prepare('SELECT * FROM sales WHERE id = ?').get(req.params.id) as
    | Record<string, unknown>
    | undefined
  if (!sale) return res.status(404).json({ error: 'Vente introuvable.' })
  if (String(sale.status) === 'annulée') {
    return res.status(400).json({ error: 'Impossible de modifier une vente annulée.' })
  }

  const body = req.body || {}
  const itemsInput = Array.isArray(body.items) ? body.items : []
  if (!itemsInput.length) return res.status(400).json({ error: 'Ajoutez au moins un article.' })

  const oldItems = JSON.parse(String(sale.items_json)) as { productId: string; quantity: number }[]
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

  for (const line of itemsInput) {
    const product = db.prepare('SELECT * FROM products WHERE id = ?').get(line.productId) as
      | Record<string, unknown>
      | undefined
    if (!product) return res.status(400).json({ error: 'Produit introuvable.' })
    const qty = Number(line.quantity) || 0
    if (qty <= 0) return res.status(400).json({ error: 'Quantité invalide.' })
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
    const product = db.prepare('SELECT * FROM products WHERE id = ?').get(productId) as
      | Record<string, unknown>
      | undefined
    if (!product) return res.status(400).json({ error: 'Produit introuvable.' })
    const available = Number(product.quantity) + (oldQtyByProduct.get(productId) || 0)
    if (newQty > available) {
      return res.status(400).json({ error: `Stock insuffisant pour ${product.name}.` })
    }
  }

  const reduction = Math.max(0, Math.round(Number(body.reduction) || 0))
  if (reduction > subtotal) {
    return res.status(400).json({ error: 'La réduction ne peut pas dépasser le total des articles.' })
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
    const livreur = db
      .prepare('SELECT * FROM livreurs WHERE id = ? AND active = 1')
      .get(deliveryPatch.carrierId) as Record<string, unknown> | undefined
    if (!livreur) return res.status(400).json({ error: 'Livreur invalide ou inactif.' })
    carrierId = String(livreur.id)
    carrierName = String(livreur.name)
  }

  if (withDelivery && deliveryPatch) {
    const phone = String(deliveryPatch.customerPhone || '').trim()
    if (!phone) return res.status(400).json({ error: 'Téléphone de livraison requis.' })
    if (!String(deliveryPatch.address || '').trim()) {
      return res.status(400).json({ error: 'Adresse de livraison requise.' })
    }
    if (!String(deliveryPatch.city || '').trim()) {
      return res.status(400).json({ error: 'Ville de livraison requise.' })
    }
  }

  const total = Math.max(0, subtotal - reduction) + (withDelivery ? deliveryFee : 0)
  const customerName =
    typeof body.customerName === 'string' ? body.customerName.trim() || null : null
  const note = typeof body.note === 'string' ? body.note.trim() || null : null
  const paymentMethod =
    typeof body.paymentMethod === 'string' && body.paymentMethod
      ? body.paymentMethod
      : String(sale.payment_method || 'espèces')
  const t = now()
  const productIds = new Set([...oldQtyByProduct.keys(), ...newQtyByProduct.keys()])

  const tx = db.transaction(() => {
    for (const productId of productIds) {
      const oldQty = oldQtyByProduct.get(productId) || 0
      const newQty = newQtyByProduct.get(productId) || 0
      const delta = newQty - oldQty
      if (delta === 0) continue
      const product = db.prepare('SELECT * FROM products WHERE id = ?').get(productId) as
        | Record<string, unknown>
        | undefined
      if (!product) continue
      const prev = Number(product.quantity)
      const nextQty = prev - delta
      db.prepare('UPDATE products SET quantity = ?, updated_at = ? WHERE id = ?').run(nextQty, t, productId)
      db.prepare(
        `INSERT INTO movements (id, product_id, type, quantity, previous_quantity, new_quantity, note, related_sale_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        newId('mov'),
        productId,
        delta > 0 ? 'vente' : 'entrée',
        Math.abs(delta),
        prev,
        nextQty,
        `Modification vente ${sale.id}`,
        sale.id,
        t,
      )
    }

    db.prepare(
      `UPDATE sales SET items_json=?, subtotal=?, reduction=?, delivery_fee=?, total=?,
        payment_method=?, customer_name=?, note=? WHERE id=?`,
    ).run(
      JSON.stringify(saleItems),
      subtotal,
      reduction,
      withDelivery ? deliveryFee : Number(sale.delivery_fee) || 0,
      total,
      paymentMethod,
      customerName,
      note,
      sale.id,
    )

    const linkedDelivery = db
      .prepare(
        `SELECT * FROM deliveries WHERE sale_id = ? AND status != 'annulée' ORDER BY created_at DESC LIMIT 1`,
      )
      .get(sale.id) as Record<string, unknown> | undefined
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
      db.prepare(
        `UPDATE deliveries SET customer_name=?, customer_phone=?, address=?, city=?,
          items_json=?, delivery_fee=?, total=?,
          carrier_id=COALESCE(?, carrier_id), carrier=COALESCE(?, carrier),
          updated_at=?
         WHERE id=?`,
      ).run(
        customerName || String(linkedDelivery.customer_name || 'Client'),
        nextPhone,
        nextAddress,
        nextCity,
        JSON.stringify(saleItems),
        deliveryFee,
        total,
        carrierId || null,
        carrierName || null,
        t,
        linkedDelivery.id,
      )
    }
  })
  tx()

  const updated = mapSale(db.prepare('SELECT * FROM sales WHERE id = ?').get(sale.id) as Record<string, unknown>)
  const deliveryRow = db
    .prepare(
      `SELECT * FROM deliveries WHERE sale_id = ? AND status != 'annulée' ORDER BY created_at DESC LIMIT 1`,
    )
    .get(sale.id) as Record<string, unknown> | undefined
  res.json({ sale: updated, delivery: deliveryRow ? mapDelivery(deliveryRow) : undefined })
})

app.post('/api/sales/:id/cancel', auth, requireRoles('superadmin'), (req, res) => {
  const user = reqUser(req)
  const account = db.prepare('SELECT password FROM users WHERE id = ?').get(user.id) as
    | { password: string }
    | undefined
  if (!account || !verifyPassword(String(req.body?.password || ''), String(account.password || ''))) {
    return res.status(403).json({ error: 'Mot de passe Super Admin incorrect.' })
  }
  const sale = db.prepare('SELECT * FROM sales WHERE id = ?').get(req.params.id) as
    | Record<string, unknown>
    | undefined
  if (!sale) return res.status(404).json({ error: 'Vente introuvable.' })
  if (sale.status === 'annulée') return res.status(400).json({ error: 'Cette vente est déjà annulée.' })

  const t = now()
  const items = JSON.parse(String(sale.items_json)) as { productId: string; quantity: number }[]
  const tx = db.transaction(() => {
    for (const item of items) {
      const product = db.prepare('SELECT * FROM products WHERE id = ?').get(item.productId) as
        | Record<string, unknown>
        | undefined
      if (!product) continue
      const prev = Number(product.quantity)
      const nextQty = prev + item.quantity
      db.prepare('UPDATE products SET quantity = ?, updated_at = ? WHERE id = ?').run(nextQty, t, item.productId)
      db.prepare(
        `INSERT INTO movements (id, product_id, type, quantity, previous_quantity, new_quantity, note, related_sale_id, created_at)
         VALUES (?, ?, 'entrée', ?, ?, ?, ?, ?, ?)`,
      ).run(
        newId('mov'),
        item.productId,
        item.quantity,
        prev,
        nextQty,
        `Annulation vente ${sale.id}`,
        sale.id,
        t,
      )
    }
    db.prepare(
      `UPDATE sales SET status='annulée', cancelled_at=?, cancelled_by_id=?, cancelled_by_name=? WHERE id=?`,
    ).run(t, user.id, user.name, sale.id)
    db.prepare(
      `UPDATE deliveries SET status='annulée', updated_at=? WHERE sale_id=? AND status != 'annulée'`,
    ).run(t, sale.id)
  })
  tx()
  res.json({ sale: mapSale(db.prepare('SELECT * FROM sales WHERE id = ?').get(sale.id) as Record<string, unknown>) })
})

app.patch('/api/deliveries/:id/status', auth, requireModule('/livraisons'), (req, res) => {
  const user = reqUser(req)
  const canManageStatus = user.role === 'livreur' || user.role === 'admin' || user.role === 'superadmin'
  if (!canManageStatus) {
    return res.status(403).json({
      error: 'Seul le livreur affecté ou un gérant peut modifier le statut d’une livraison.',
    })
  }
  const delivery = db.prepare('SELECT * FROM deliveries WHERE id = ?').get(req.params.id) as
    | Record<string, unknown>
    | undefined
  if (!delivery) return res.status(404).json({ error: 'Livraison introuvable.' })

  if (user.role === 'livreur') {
    if (!user.livreurId || delivery.carrier_id !== user.livreurId) {
      return res.status(403).json({ error: 'Cette livraison ne vous est pas affectée.' })
    }
  }

  const status = String(req.body?.status || '')
  const allowed = ['en_préparation', 'expédiée', 'en_transit', 'livrée', 'non_livrée', 'annulée']
  if (!allowed.includes(status)) return res.status(400).json({ error: 'Statut invalide.' })

  const previousStatus = String(delivery.status || '')
  if (user.role === 'livreur') {
    if (previousStatus === 'livrée' || previousStatus === 'non_livrée' || previousStatus === 'annulée') {
      return res.status(403).json({
        error: 'Cette livraison est déjà validée et ne peut plus être modifiée.',
      })
    }
    const livreurAllowed = ['en_préparation', 'expédiée', 'en_transit', 'livrée', 'non_livrée']
    if (!livreurAllowed.includes(status)) {
      return res.status(403).json({
        error: 'Le livreur ne peut pas appliquer ce statut.',
      })
    }
  }
  if (previousStatus === 'annulée' && status !== 'annulée') {
    if (user.role !== 'superadmin') {
      return res.status(403).json({
        error: 'Seule la direction (Super Admin) peut modifier une livraison annulée.',
      })
    }
    const account = db.prepare('SELECT password FROM users WHERE id = ?').get(user.id) as
      | { password: string }
      | undefined
    if (!account || !verifyPassword(String(req.body?.password || ''), String(account.password || ''))) {
      return res.status(403).json({ error: 'Mot de passe Super Admin incorrect.' })
    }
  }

  const t = now()
  let cancelledSaleId: string | undefined
  let paidSaleId: string | undefined
  const tx = db.transaction(() => {
    if (status === 'livrée') {
      db.prepare(
        `UPDATE deliveries SET status=?, updated_at=?,
         delivered_at=CASE WHEN delivered_at IS NULL OR delivered_at = '' THEN ? ELSE delivered_at END,
         payment_confirmed_at=COALESCE(payment_confirmed_at, ?),
         payment_confirmed_by_id=COALESCE(payment_confirmed_by_id, ?),
         payment_confirmed_by_name=COALESCE(payment_confirmed_by_name, ?)
         WHERE id=?`,
      ).run(status, t, t, t, user.id, user.name, delivery.id)
      const saleId = delivery.sale_id ? String(delivery.sale_id) : ''
      if (saleId) {
        const sale = db.prepare('SELECT * FROM sales WHERE id = ?').get(saleId) as
          | Record<string, unknown>
          | undefined
        if (sale && String(sale.status) === 'en_attente') {
          db.prepare(
            `UPDATE sales SET status='payée', paid_at=?, paid_by_id=?, paid_by_name=? WHERE id=?`,
          ).run(t, user.id, user.name, sale.id)
          paidSaleId = String(sale.id)
        }
      }
    } else {
      db.prepare(
        `UPDATE deliveries SET status=?, updated_at=?, delivered_at=CASE WHEN ?='livrée' THEN ? ELSE delivered_at END WHERE id=?`,
      ).run(status, t, status, t, delivery.id)
    }

    if (status === 'annulée' && previousStatus !== 'annulée') {
      const saleId = delivery.sale_id ? String(delivery.sale_id) : ''
      if (saleId) {
        const sale = db.prepare('SELECT * FROM sales WHERE id = ?').get(saleId) as
          | Record<string, unknown>
          | undefined
        if (sale && String(sale.status) !== 'annulée') {
          const items = JSON.parse(String(sale.items_json)) as { productId: string; quantity: number }[]
          for (const item of items) {
            const product = db.prepare('SELECT * FROM products WHERE id = ?').get(item.productId) as
              | Record<string, unknown>
              | undefined
            if (!product) continue
            const prev = Number(product.quantity)
            const nextQty = prev + item.quantity
            db.prepare('UPDATE products SET quantity = ?, updated_at = ? WHERE id = ?').run(
              nextQty,
              t,
              item.productId,
            )
            db.prepare(
              `INSERT INTO movements (id, product_id, type, quantity, previous_quantity, new_quantity, note, related_sale_id, created_at)
               VALUES (?, ?, 'entrée', ?, ?, ?, ?, ?, ?)`,
            ).run(
              newId('mov'),
              item.productId,
              item.quantity,
              prev,
              nextQty,
              `Annulation livraison → vente ${sale.id}`,
              sale.id,
              t,
            )
          }
          db.prepare(
            `UPDATE sales SET status='annulée', cancelled_at=?, cancelled_by_id=?, cancelled_by_name=? WHERE id=?`,
          ).run(t, user.id, user.name, sale.id)
          cancelledSaleId = String(sale.id)
        }
      } else {
        const items = JSON.parse(String(delivery.items_json || '[]')) as {
          productId?: string
          quantity?: number
        }[]
        for (const item of items) {
          if (!item.productId || !item.quantity) continue
          const product = db.prepare('SELECT * FROM products WHERE id = ?').get(item.productId) as
            | Record<string, unknown>
            | undefined
          if (!product) continue
          const prev = Number(product.quantity)
          const nextQty = prev + Number(item.quantity)
          db.prepare('UPDATE products SET quantity = ?, updated_at = ? WHERE id = ?').run(
            nextQty,
            t,
            item.productId,
          )
          db.prepare(
            `INSERT INTO movements (id, product_id, type, quantity, previous_quantity, new_quantity, note, related_delivery_id, created_at)
             VALUES (?, ?, 'entrée', ?, ?, ?, ?, ?, ?)`,
          ).run(
            newId('mov'),
            item.productId,
            item.quantity,
            prev,
            nextQty,
            `Annulation livraison ${delivery.tracking_code || delivery.id}`,
            delivery.id,
            t,
          )
        }
      }
    }
  })
  tx()

  const linkedSaleId = cancelledSaleId || paidSaleId
  res.json({
    delivery: mapDelivery(
      db.prepare('SELECT * FROM deliveries WHERE id = ?').get(delivery.id) as Record<string, unknown>,
    ),
    sale: linkedSaleId
      ? mapSale(db.prepare('SELECT * FROM sales WHERE id = ?').get(linkedSaleId) as Record<string, unknown>)
      : undefined,
  })
})

app.post('/api/deliveries/:id/confirm-payment', auth, requireModule('/livraisons'), (req, res) => {
  const user = reqUser(req)
  const canConfirm = user.role === 'livreur' || user.role === 'admin' || user.role === 'superadmin'
  if (!canConfirm) {
    return res.status(403).json({
      error: 'Seul le livreur affecté ou un gérant peut confirmer le paiement d’une livraison.',
    })
  }
  const delivery = db.prepare('SELECT * FROM deliveries WHERE id = ?').get(req.params.id) as
    | Record<string, unknown>
    | undefined
  if (!delivery) return res.status(404).json({ error: 'Livraison introuvable.' })
  if (user.role === 'livreur') {
    if (!user.livreurId || delivery.carrier_id !== user.livreurId) {
      return res.status(403).json({ error: 'Cette livraison ne vous est pas affectée.' })
    }
  }
  if (!delivery.sale_id) return res.status(400).json({ error: 'Cette livraison n’est liée à aucune vente.' })
  if (delivery.status === 'annulée') {
    return res.status(400).json({ error: 'Impossible de confirmer le paiement d’une livraison annulée.' })
  }
  const t = now()
  const tx = db.transaction(() => {
    const sale = db.prepare('SELECT * FROM sales WHERE id = ?').get(delivery.sale_id) as
      | Record<string, unknown>
      | undefined
    if (!sale) throw Object.assign(new Error('Vente introuvable.'), { status: 404 })
    if (sale.status === 'annulée') throw Object.assign(new Error('Cette vente est annulée.'), { status: 400 })
    if (sale.status === 'en_attente') {
      db.prepare(
        `UPDATE sales SET status='payée', paid_at=?, paid_by_id=?, paid_by_name=? WHERE id=?`,
      ).run(t, user.id, user.name, sale.id)
    }
    db.prepare(
      `UPDATE deliveries SET payment_confirmed_at=?, payment_confirmed_by_id=?, payment_confirmed_by_name=?,
       status=CASE WHEN status IN ('en_préparation','expédiée','en_transit') THEN 'livrée' ELSE status END,
       delivered_at=CASE WHEN delivered_at IS NULL OR delivered_at = '' THEN ? ELSE delivered_at END,
       updated_at=? WHERE id=?`,
    ).run(t, user.id, user.name, t, t, delivery.id)
  })
  try {
    tx()
  } catch (e) {
    const status = (e as { status?: number })?.status
    if (status === 404 || status === 400) {
      return res.status(status).json({ error: (e as Error).message })
    }
    throw e
  }
  res.json({
    delivery: mapDelivery(
      db.prepare('SELECT * FROM deliveries WHERE id = ?').get(delivery.id) as Record<string, unknown>,
    ),
    sale: mapSale(db.prepare('SELECT * FROM sales WHERE id = ?').get(delivery.sale_id) as Record<string, unknown>),
  })
})

app.get('/api/deliveries/mine', auth, requireModule('/livraisons'), (req, res) => {
  res.json(loadDeliveriesForViewer(reqUser(req)))
})

app.post(
  '/api/deliveries',
  auth,
  requireModule('/livraisons'),
  denyRoles('livreur'),
  (req, res) => {
  const body = req.body || {}
  const itemsInput = Array.isArray(body.items) ? body.items : []
  const saleItems: {
    productId: string
    productName: string
    quantity: number
    unitPrice: number
    lineTotal: number
  }[] = []
  let total = 0
  for (const line of itemsInput) {
    const product = db.prepare('SELECT * FROM products WHERE id = ?').get(line.productId) as
      | Record<string, unknown>
      | undefined
    if (!product) return res.status(400).json({ error: 'Produit introuvable.' })
    const qty = Number(line.quantity) || 0
    if (qty <= 0 || Number(product.quantity) < qty) {
      return res.status(400).json({ error: 'Stock insuffisant.' })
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
  const livreur = db.prepare('SELECT * FROM livreurs WHERE id = ? AND active = 1').get(body.carrierId) as
    | Record<string, unknown>
    | undefined
  if (!livreur) return res.status(400).json({ error: 'Livreur invalide ou inactif.' })

  const t = now()
  const dlvId = newId('dlv')
  const tx = db.transaction(() => {
    for (const item of saleItems) {
      const product = db.prepare('SELECT * FROM products WHERE id = ?').get(item.productId) as Record<
        string,
        unknown
      >
      const prev = Number(product.quantity)
      const nextQty = prev - item.quantity
      db.prepare('UPDATE products SET quantity = ?, updated_at = ? WHERE id = ?').run(nextQty, t, item.productId)
      db.prepare(
        `INSERT INTO movements (id, product_id, type, quantity, previous_quantity, new_quantity, note, related_delivery_id, created_at)
         VALUES (?, ?, 'livraison', ?, ?, ?, ?, ?, ?)`,
      ).run(newId('mov'), item.productId, item.quantity, prev, nextQty, `Livraison`, dlvId, t)
    }
    db.prepare(
      `INSERT INTO deliveries (id, customer_name, customer_phone, address, city, items_json, delivery_fee, total, status,
        tracking_code, carrier_id, carrier, note, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?, 'en_préparation', ?, ?, ?, ?, ?, ?)`,
    ).run(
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
      body.note?.trim() || null,
      t,
      t,
    )
  })
  tx()
  res.json({
    delivery: mapDelivery(db.prepare('SELECT * FROM deliveries WHERE id = ?').get(dlvId) as Record<string, unknown>),
  })
})

app.get('/api/livreurs', auth, requireModule('/livreurs', '/ventes', '/livraisons'), (_req, res) => {
  const rows = db.prepare('SELECT * FROM livreurs ORDER BY name').all() as Record<string, unknown>[]
  // List never returns phones / ID docs / photos.
  res.json({ livreurs: rows.map(mapLivreurSummary) })
})

app.post('/api/livreurs', auth, requireRoles('admin'), (req, res) => {
  const p = req.body || {}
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
    id_photo_recto: p.idPhotoRecto || null,
    id_photo_verso: p.idPhotoVerso || null,
    license_photo_recto: p.licensePhotoRecto || null,
    license_photo_verso: p.licensePhotoVerso || null,
    activity_start_date: String(p.activityStartDate || ''),
    emergency_contact_name: String(p.emergencyContactName || ''),
    emergency_contact_phone: String(p.emergencyContactPhone || ''),
    note: p.note || null,
    active: p.active === false ? 0 : 1,
    created_at: t,
    updated_at: t,
  }
  db.prepare(
    `INSERT INTO livreurs (id, name, birth_date, residence, contact1, contact2, id_number, license_number,
      id_photo_recto, id_photo_verso, license_photo_recto, license_photo_verso, activity_start_date,
      emergency_contact_name, emergency_contact_phone, note, active, created_at, updated_at)
     VALUES (@id, @name, @birth_date, @residence, @contact1, @contact2, @id_number, @license_number,
      @id_photo_recto, @id_photo_verso, @license_photo_recto, @license_photo_verso, @activity_start_date,
      @emergency_contact_name, @emergency_contact_phone, @note, @active, @created_at, @updated_at)`,
  ).run(row)
  res.json({ livreur: mapLivreur(row) })
})

app.patch('/api/livreurs/:id', auth, requireRoles('admin'), (req, res) => {
  const existing = db.prepare('SELECT * FROM livreurs WHERE id = ?').get(req.params.id) as
    | Record<string, unknown>
    | undefined
  if (!existing) return res.status(404).json({ error: 'Livreur introuvable.' })
  const p = req.body || {}
  const t = now()
  const next = {
    ...existing,
    name: p.name !== undefined ? String(p.name).trim() : existing.name,
    birth_date: p.birthDate !== undefined ? String(p.birthDate) : existing.birth_date,
    residence: p.residence !== undefined ? String(p.residence) : existing.residence,
    contact1: p.contact1 !== undefined ? String(p.contact1) : existing.contact1,
    contact2: p.contact2 !== undefined ? String(p.contact2) : existing.contact2,
    id_number: p.idNumber !== undefined ? String(p.idNumber) : existing.id_number,
    license_number: p.licenseNumber !== undefined ? String(p.licenseNumber) : existing.license_number,
    id_photo_recto: p.idPhotoRecto !== undefined ? p.idPhotoRecto : existing.id_photo_recto,
    id_photo_verso: p.idPhotoVerso !== undefined ? p.idPhotoVerso : existing.id_photo_verso,
    license_photo_recto:
      p.licensePhotoRecto !== undefined ? p.licensePhotoRecto : existing.license_photo_recto,
    license_photo_verso:
      p.licensePhotoVerso !== undefined ? p.licensePhotoVerso : existing.license_photo_verso,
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
  db.prepare(
    `UPDATE livreurs SET name=@name, birth_date=@birth_date, residence=@residence, contact1=@contact1, contact2=@contact2,
     id_number=@id_number, license_number=@license_number, id_photo_recto=@id_photo_recto, id_photo_verso=@id_photo_verso,
     license_photo_recto=@license_photo_recto, license_photo_verso=@license_photo_verso,
     activity_start_date=@activity_start_date, emergency_contact_name=@emergency_contact_name,
     emergency_contact_phone=@emergency_contact_phone, note=@note, active=@active, updated_at=@updated_at WHERE id=@id`,
  ).run(next)
  res.json({ livreur: mapLivreur(next) })
})

app.delete('/api/livreurs/:id', auth, requireRoles('admin'), (req, res) => {
  db.prepare('DELETE FROM livreurs WHERE id = ?').run(req.params.id)
  res.json({ ok: true })
})

app.get('/api/users', auth, requireRoles('admin'), (_req, res) => {
  const users = (db.prepare('SELECT * FROM users ORDER BY name').all() as Record<string, unknown>[]).map(mapUser)
  res.json({ users, roleAccess: loadRoleAccess() })
})

app.post('/api/users', auth, requireRoles('admin'), (req, res) => {
  const actor = reqUser(req)
  const p = req.body || {}
  if (p.role === 'superadmin' && actor.role !== 'superadmin') {
    return res.status(403).json({ error: 'Seul un Super Admin peut créer un Super Admin.' })
  }
  if (p.role === 'livreur' && !p.livreurId) {
    return res.status(400).json({ error: 'Sélectionnez la fiche livreur liée.' })
  }
  const plain = String(p.password || '')
  if (!plain) return res.status(400).json({ error: 'Mot de passe requis.' })
  const policyError = validatePasswordPolicy(plain)
  if (policyError) return res.status(400).json({ error: policyError })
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
    db.prepare(
      `INSERT INTO users (id, name, username, password, role, livreur_id, active, created_at, updated_at)
       VALUES (@id, @name, @username, @password, @role, @livreur_id, @active, @created_at, @updated_at)`,
    ).run(row)
  } catch {
    return res.status(400).json({ error: 'Cet identifiant existe déjà.' })
  }
  res.json({ user: mapUser(row) })
})

app.patch('/api/users/:id', auth, requireRoles('admin'), (req, res) => {
  const actor = reqUser(req)
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id) as
    | Record<string, unknown>
    | undefined
  if (!existing) return res.status(404).json({ error: 'Utilisateur introuvable.' })
  if (existing.role === 'superadmin' && actor.role !== 'superadmin') {
    return res.status(403).json({ error: 'Seul un Super Admin peut modifier un Super Admin.' })
  }
  const p = req.body || {}
  const nextRole = p.role ?? existing.role
  if (nextRole === 'superadmin' && actor.role !== 'superadmin') {
    return res.status(403).json({ error: 'Seul un Super Admin peut attribuer ce rôle.' })
  }
  if (p.password) {
    const policyError = validatePasswordPolicy(String(p.password))
    if (policyError) return res.status(400).json({ error: policyError })
  }
  const t = now()
  const next = {
    ...existing,
    name: p.name !== undefined ? String(p.name).trim() : existing.name,
    username:
      p.username !== undefined
        ? String(p.username).trim().toLowerCase()
        : existing.username,
    password: p.password ? hashPassword(String(p.password)) : existing.password,
    role: nextRole,
    livreur_id: nextRole === 'livreur' ? p.livreurId || existing.livreur_id : null,
    active: p.active !== undefined ? (p.active ? 1 : 0) : existing.active,
    updated_at: t,
  }
  db.prepare(
    `UPDATE users SET name=@name, username=@username, password=@password, role=@role, livreur_id=@livreur_id,
     active=@active, updated_at=@updated_at WHERE id=@id`,
  ).run(next)
  res.json({ user: mapUser(next) })
})

app.delete('/api/users/:id', auth, requireRoles('admin'), (req, res) => {
  const actor = reqUser(req)
  if (actor.id === req.params.id) {
    return res.status(400).json({ error: 'Vous ne pouvez pas supprimer votre propre compte.' })
  }
  const target = db.prepare('SELECT id, role FROM users WHERE id = ?').get(req.params.id) as
    | { id: string; role: string }
    | undefined
  if (!target) return res.status(404).json({ error: 'Utilisateur introuvable.' })
  if (target.role === 'superadmin' && actor.role !== 'superadmin') {
    return res.status(403).json({ error: 'Seul un Super Admin peut supprimer un Super Admin.' })
  }
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(req.params.id)
  db.prepare('DELETE FROM users WHERE id = ?').run(req.params.id)
  res.json({ ok: true })
})

app.put('/api/role-access', auth, requireRoles('admin'), (req, res) => {
  const { role, route, enabled } = req.body || {}
  const roleKey = String(role || '')
  const routeKey = String(route || '')
  const on = Boolean(enabled)
  const err = canToggleRoleModule(roleKey, routeKey, on)
  if (err) return res.status(400).json({ error: err })
  if (on) {
    db.prepare('INSERT OR IGNORE INTO role_access (role, route) VALUES (?, ?)').run(roleKey, routeKey)
  } else {
    db.prepare('DELETE FROM role_access WHERE role = ? AND route = ?').run(roleKey, routeKey)
  }
  res.json({ roleAccess: loadRoleAccess() })
})

/** Reset a role to its recommended access mode modules. */
app.post('/api/role-access/apply-mode', auth, requireRoles('admin'), (req, res) => {
  const roleKey = String(req.body?.role || '')
  const modules = applyRoleModeModules(roleKey)
  if (!modules.length || roleKey === 'superadmin') {
    return res.status(400).json({ error: 'Mode d’accès invalide.' })
  }
  const tx = db.transaction(() => {
    db.prepare('DELETE FROM role_access WHERE role = ?').run(roleKey)
    const insert = db.prepare('INSERT INTO role_access (role, route) VALUES (?, ?)')
    for (const route of modules) insert.run(roleKey, route)
  })
  tx()
  res.json({ roleAccess: loadRoleAccess() })
})

const dist = path.resolve(__dirname, '../../dist')
// Only the Vite build output is public — never project root / data / server runtime.
app.use(express.static(dist, { index: false, dotfiles: 'deny' }))
app.get(/^(?!\/api).*/, (_req, res) => {
  res.sendFile(path.join(dist, 'index.html'), (err) => {
    if (err) res.status(404).json({ error: 'Frontend non buildé. Lancez npm run build.' })
  })
})

app.listen(PORT, '0.0.0.0', () => {
  console.log(`ECLAT PLUS API on http://0.0.0.0:${PORT}`)
})
