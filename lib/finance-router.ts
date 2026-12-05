import { randomBytes } from 'node:crypto'
import { sql, sqlOne, withTransaction, type SqlFn } from './db'

type AuthUser = {
  id: string
  name: string
  username: string
  role: string
  livreurId?: string | null
}

type Respond = (status: number, body: unknown) => Response

const DEFAULT_EXPENSE_CATEGORIES = [
  { name: 'Loyer', kind: 'fixe' },
  { name: 'Électricité', kind: 'fixe' },
  { name: 'Eau', kind: 'fixe' },
  { name: 'Internet', kind: 'fixe' },
  { name: 'Téléphone', kind: 'fixe' },
  { name: 'Salaires', kind: 'fixe' },
  { name: 'Charges diverses', kind: 'fixe' },
  { name: 'Transport', kind: 'variable' },
  { name: 'Livraison des produits', kind: 'variable' },
  { name: 'Carburant', kind: 'variable' },
  { name: 'Emballages et sachets', kind: 'variable' },
  { name: 'Fournitures', kind: 'variable' },
  { name: 'Communication et publicité', kind: 'variable' },
  { name: 'Sponsoring et promotion TikTok', kind: 'variable' },
  { name: 'Entretien et réparation', kind: 'variable' },
  { name: 'Frais de transfert Mobile Money', kind: 'variable' },
  { name: 'Frais bancaires', kind: 'variable' },
  { name: 'Achats de petits équipements', kind: 'variable' },
  { name: 'Autres dépenses', kind: 'variable' },
]

const DEFAULT_TREASURY_ACCOUNTS = [
  { code: 'caisse', name: 'Caisse physique', kind: 'caisse' },
  { code: 'orange_money', name: 'Orange Money', kind: 'mobile' },
  { code: 'mtn_money', name: 'MTN Money', kind: 'mobile' },
  { code: 'moov_money', name: 'Moov Money', kind: 'mobile' },
  { code: 'wave', name: 'Wave', kind: 'mobile' },
  { code: 'banque', name: 'Compte bancaire', kind: 'banque' },
]

const PAYMENT_METHODS = [
  'espèces',
  'orange_money',
  'mtn_money',
  'moov_money',
  'wave',
  'virement',
  'chèque',
]

function now() {
  return new Date().toISOString()
}

function newId(prefix: string) {
  return `${prefix}_${randomBytes(5).toString('hex')}`
}

function matchPath(pathname: string, pattern: string): Record<string, string> | null {
  const pathParts = pathname.split('/').filter(Boolean)
  const patternParts = pattern.split('/').filter(Boolean)
  if (pathParts.length !== patternParts.length) return null
  const params: Record<string, string> = {}
  for (let i = 0; i < patternParts.length; i++) {
    const pp = patternParts[i]!
    const vp = pathParts[i]!
    if (pp.startsWith(':')) params[pp.slice(1)] = decodeURIComponent(vp)
    else if (pp !== vp) return null
  }
  return params
}

function canManageFinance(role: string) {
  return role === 'superadmin' || role === 'admin' || role === 'comptable'
}

function canEditFinance(role: string) {
  return role === 'superadmin' || role === 'admin' || role === 'comptable'
}

function paymentStatusFrom(total: number, paid: number) {
  if (paid <= 0) return 'impayé'
  if (paid + 0.0001 >= total) return 'payé'
  return 'partiel'
}

async function nextSeq(key: string, q: SqlFn = sql) {
  const rows = await q<{ value: string }>('SELECT value FROM meta WHERE key = $1', [key])
  const current = Math.max(1, Number(rows[0]?.value || 1))
  await q(
    `INSERT INTO meta (key, value) VALUES ($1, $2)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    [key, String(current + 1)],
  )
  return current
}

function formatSupplierCode(n: number) {
  return `FRN-${String(n).padStart(4, '0')}`
}
function formatPurchaseId(n: number) {
  return `ACH-${String(n).padStart(6, '0')}`
}
function formatExpenseId(n: number) {
  return `DEP-${String(n).padStart(6, '0')}`
}
function formatPaymentId(n: number) {
  return `PAY-${String(n).padStart(6, '0')}`
}

async function ensureFinanceDefaults() {
  const catCount = Number(
    (await sqlOne<{ c: string | number }>('SELECT COUNT(*)::int AS c FROM expense_categories'))?.c || 0,
  )
  const accCount = Number(
    (await sqlOne<{ c: string | number }>('SELECT COUNT(*)::int AS c FROM treasury_accounts'))?.c || 0,
  )
  const t = now()
  if (catCount === 0) {
    for (const c of DEFAULT_EXPENSE_CATEGORIES) {
      await sql(
        `INSERT INTO expense_categories (id, name, kind, active, created_at)
         VALUES ($1, $2, $3, 1, $4) ON CONFLICT (name) DO NOTHING`,
        [newId('xcat'), c.name, c.kind, t],
      )
    }
  }
  if (accCount === 0) {
    for (const a of DEFAULT_TREASURY_ACCOUNTS) {
      await sql(
        `INSERT INTO treasury_accounts (id, code, name, kind, opening_balance, active, created_at, updated_at)
         VALUES ($1, $2, $3, $4, 0, 1, $5, $5) ON CONFLICT (code) DO NOTHING`,
        [newId('tacc'), a.code, a.name, a.kind, t],
      )
    }
  }

  // Grant finance routes to existing admin/superadmin/comptable access maps.
  const financeRoutes = ['/finances', '/fournisseurs', '/achats', '/depenses', '/tresorerie']
  for (const role of ['superadmin', 'admin', 'comptable']) {
    for (const route of financeRoutes) {
      await sql('INSERT INTO role_access (role, route) VALUES ($1, $2) ON CONFLICT DO NOTHING', [
        role,
        route,
      ])
    }
  }
}

async function audit(
  action: string,
  entityType: string,
  entityId: string,
  detail: string,
  user: AuthUser,
  q: SqlFn = sql,
) {
  await q(
    `INSERT INTO finance_audit_log (id, action, entity_type, entity_id, detail, user_id, user_name, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [newId('aud'), action, entityType, entityId, detail, user.id, user.name, now()],
  )
}

async function isPeriodClosed(isoDate: string) {
  const d = isoDate.slice(0, 10)
  const monthKey = d.slice(0, 7)
  const yearKey = d.slice(0, 4)
  const closed = await sqlOne<{ id: string }>(
    `SELECT id FROM finance_closures
     WHERE (period_type = 'month' AND period_key = $1)
        OR (period_type = 'year' AND period_key = $2)
     LIMIT 1`,
    [monthKey, yearKey],
  )
  return Boolean(closed)
}

function mapSupplier(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    code: String(r.code),
    name: String(r.name),
    contactName: String(r.contact_name || ''),
    phone: String(r.phone || ''),
    whatsapp: String(r.whatsapp || ''),
    email: String(r.email || ''),
    address: String(r.address || ''),
    city: String(r.city || ''),
    country: String(r.country || ''),
    note: r.note ? String(r.note) : undefined,
    active: Boolean(r.active),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }
}

function mapPurchase(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    supplierId: String(r.supplier_id),
    supplierName: String(r.supplier_name),
    invoiceRef: String(r.invoice_ref || ''),
    purchaseDate: String(r.purchase_date),
    items: JSON.parse(String(r.items_json || '[]')),
    subtotal: Number(r.subtotal || 0),
    discount: Number(r.discount || 0),
    shippingFee: Number(r.shipping_fee || 0),
    otherFees: Number(r.other_fees || 0),
    total: Number(r.total || 0),
    amountPaid: Number(r.amount_paid || 0),
    balanceDue: Number(r.balance_due || 0),
    paymentStatus: String(r.payment_status),
    paymentTerms: String(r.payment_terms),
    dueDate: r.due_date ? String(r.due_date) : undefined,
    attachmentName: r.attachment_name ? String(r.attachment_name) : undefined,
    attachmentMime: r.attachment_mime ? String(r.attachment_mime) : undefined,
    hasAttachment: Boolean(r.attachment_data),
    status: String(r.status),
    note: r.note ? String(r.note) : undefined,
    createdById: r.created_by_id ? String(r.created_by_id) : undefined,
    createdByName: r.created_by_name ? String(r.created_by_name) : undefined,
    cancelledAt: r.cancelled_at ? String(r.cancelled_at) : undefined,
    cancelReason: r.cancel_reason ? String(r.cancel_reason) : undefined,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }
}

function mapPayment(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    supplierId: String(r.supplier_id),
    purchaseId: r.purchase_id ? String(r.purchase_id) : undefined,
    paymentDate: String(r.payment_date),
    amount: Number(r.amount || 0),
    method: String(r.method),
    accountId: r.account_id ? String(r.account_id) : undefined,
    accountName: r.account_name ? String(r.account_name) : undefined,
    reference: String(r.reference || ''),
    note: r.note ? String(r.note) : undefined,
    status: String(r.status),
    createdById: r.created_by_id ? String(r.created_by_id) : undefined,
    createdByName: r.created_by_name ? String(r.created_by_name) : undefined,
    cancelReason: r.cancel_reason ? String(r.cancel_reason) : undefined,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }
}

function mapExpense(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    expenseDate: String(r.expense_date),
    categoryId: String(r.category_id),
    categoryName: String(r.category_name),
    label: String(r.label),
    beneficiary: String(r.beneficiary || ''),
    amount: Number(r.amount || 0),
    method: String(r.method),
    accountId: r.account_id ? String(r.account_id) : undefined,
    accountName: r.account_name ? String(r.account_name) : undefined,
    attachmentName: r.attachment_name ? String(r.attachment_name) : undefined,
    hasAttachment: Boolean(r.attachment_data),
    note: r.note ? String(r.note) : undefined,
    status: String(r.status),
    createdById: r.created_by_id ? String(r.created_by_id) : undefined,
    createdByName: r.created_by_name ? String(r.created_by_name) : undefined,
    cancelReason: r.cancel_reason ? String(r.cancel_reason) : undefined,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }
}

function mapAccount(r: Record<string, unknown>, balance: number) {
  return {
    id: String(r.id),
    code: String(r.code),
    name: String(r.name),
    kind: String(r.kind),
    openingBalance: Number(r.opening_balance || 0),
    balance,
    active: Boolean(r.active),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }
}

function mapTx(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    accountId: String(r.account_id),
    txDate: String(r.tx_date),
    direction: String(r.direction),
    amount: Number(r.amount || 0),
    method: String(r.method || ''),
    category: String(r.category || ''),
    reference: String(r.reference || ''),
    note: r.note ? String(r.note) : undefined,
    relatedSaleId: r.related_sale_id ? String(r.related_sale_id) : undefined,
    relatedPurchaseId: r.related_purchase_id ? String(r.related_purchase_id) : undefined,
    relatedPaymentId: r.related_payment_id ? String(r.related_payment_id) : undefined,
    relatedExpenseId: r.related_expense_id ? String(r.related_expense_id) : undefined,
    relatedDeliveryId: r.related_delivery_id ? String(r.related_delivery_id) : undefined,
    transferGroupId: r.transfer_group_id ? String(r.transfer_group_id) : undefined,
    status: String(r.status),
    createdById: r.created_by_id ? String(r.created_by_id) : undefined,
    createdByName: r.created_by_name ? String(r.created_by_name) : undefined,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }
}

async function accountBalance(accountId: string, opening: number) {
  const row = await sqlOne<{ ent: string | number; sort: string | number }>(
    `SELECT
       COALESCE(SUM(CASE WHEN direction = 'entrée' AND status = 'validé' THEN amount ELSE 0 END), 0) AS ent,
       COALESCE(SUM(CASE WHEN direction = 'sortie' AND status = 'validé' THEN amount ELSE 0 END), 0) AS sort
     FROM treasury_transactions WHERE account_id = $1`,
    [accountId],
  )
  return opening + Number(row?.ent || 0) - Number(row?.sort || 0)
}

async function supplierStats(supplierId: string) {
  const row = await sqlOne<{
    c: string | number
    total: string | number
    paid: string | number
    last_at: string | null
  }>(
    `SELECT COUNT(*)::int AS c,
            COALESCE(SUM(CASE WHEN status = 'validé' THEN total ELSE 0 END), 0) AS total,
            COALESCE(SUM(CASE WHEN status = 'validé' THEN amount_paid ELSE 0 END), 0) AS paid,
            MAX(CASE WHEN status = 'validé' THEN purchase_date ELSE NULL END) AS last_at
     FROM purchases WHERE supplier_id = $1`,
    [supplierId],
  )
  const purchaseTotal = Number(row?.total || 0)
  const paidTotal = Number(row?.paid || 0)
  return {
    purchaseCount: Number(row?.c || 0),
    purchaseTotal,
    paidTotal,
    balanceDue: Math.max(0, purchaseTotal - paidTotal),
    lastPurchaseAt: row?.last_at || undefined,
  }
}

async function refreshPurchasePaid(purchaseId: string, q: SqlFn) {
  const purchaseRows = await q<Record<string, unknown>>('SELECT * FROM purchases WHERE id = $1', [
    purchaseId,
  ])
  const purchase = purchaseRows[0]
  if (!purchase || String(purchase.status) === 'annulé') return
  const paidRow = await q<{ paid: string | number }>(
    `SELECT COALESCE(SUM(amount), 0) AS paid FROM supplier_payments
     WHERE purchase_id = $1 AND status = 'validé'`,
    [purchaseId],
  )
  const paid = Number(paidRow[0]?.paid || 0)
  const total = Number(purchase.total || 0)
  const balance = Math.max(0, total - paid)
  await q(
    `UPDATE purchases SET amount_paid = $1, balance_due = $2, payment_status = $3, updated_at = $4 WHERE id = $5`,
    [paid, balance, paymentStatusFrom(total, paid), now(), purchaseId],
  )
}

/**
 * Finance module routes. Returns null if path is not a finance endpoint.
 */
export async function handleFinanceRequest(opts: {
  method: string
  pathname: string
  request: Request
  authed: AuthUser
  respond: Respond
  readJsonBody: (request: Request) => Promise<unknown>
}): Promise<Response | null> {
  const { method, pathname, request, authed, respond, readJsonBody } = opts
  if (!pathname.startsWith('/api/finance') && !pathname.startsWith('/api/suppliers') &&
      !pathname.startsWith('/api/purchases') && !pathname.startsWith('/api/expenses') &&
      !pathname.startsWith('/api/treasury')) {
    return null
  }

  if (!canManageFinance(authed.role)) {
    return respond(403, { error: 'Accès finance réservé à l’admin / comptable.' })
  }

  await ensureFinanceDefaults()

  // ——— Suppliers ———
  if (method === 'GET' && pathname === '/api/suppliers') {
    const rows = await sql<Record<string, unknown>>('SELECT * FROM suppliers ORDER BY name ASC')
    const suppliers = []
    for (const r of rows) {
      const s = mapSupplier(r)
      suppliers.push({ ...s, stats: await supplierStats(s.id) })
    }
    return respond(200, { suppliers })
  }

  if (method === 'POST' && pathname === '/api/suppliers') {
    if (!canEditFinance(authed.role)) return respond(403, { error: 'Accès refusé.' })
    const body = (await readJsonBody(request)) as Record<string, unknown>
    const name = String(body.name || '').trim()
    if (!name) return respond(400, { error: 'Nom du fournisseur requis.' })
    const t = now()
    const seq = await nextSeq('supplier_sequence')
    const id = newId('sup')
    const code = formatSupplierCode(seq)
    await sql(
      `INSERT INTO suppliers (id, code, name, contact_name, phone, whatsapp, email, address, city, country, note, active, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$13)`,
      [
        id,
        code,
        name,
        String(body.contactName || '').trim(),
        String(body.phone || '').trim(),
        String(body.whatsapp || '').trim(),
        String(body.email || '').trim(),
        String(body.address || '').trim(),
        String(body.city || '').trim(),
        String(body.country || "Côte d'Ivoire").trim(),
        typeof body.note === 'string' ? body.note.trim() || null : null,
        body.active === false ? 0 : 1,
        t,
      ],
    )
    await audit('create', 'supplier', id, `Création fournisseur ${code}`, authed)
    const row = (await sqlOne<Record<string, unknown>>('SELECT * FROM suppliers WHERE id = $1', [id]))!
    return respond(200, { supplier: { ...mapSupplier(row), stats: await supplierStats(id) } })
  }

  {
    const params = matchPath(pathname, '/api/suppliers/:id')
    if (params && method === 'GET') {
      const row = await sqlOne<Record<string, unknown>>('SELECT * FROM suppliers WHERE id = $1', [
        params.id,
      ])
      if (!row) return respond(404, { error: 'Fournisseur introuvable.' })
      const purchases = (
        await sql<Record<string, unknown>>(
          `SELECT * FROM purchases WHERE supplier_id = $1 ORDER BY purchase_date DESC`,
          [params.id],
        )
      ).map(mapPurchase)
      const payments = (
        await sql<Record<string, unknown>>(
          `SELECT * FROM supplier_payments WHERE supplier_id = $1 ORDER BY payment_date DESC`,
          [params.id],
        )
      ).map(mapPayment)
      return respond(200, {
        supplier: { ...mapSupplier(row), stats: await supplierStats(params.id) },
        purchases,
        payments,
      })
    }
    if (params && method === 'PATCH') {
      if (!canEditFinance(authed.role)) return respond(403, { error: 'Accès refusé.' })
      const existing = await sqlOne<Record<string, unknown>>('SELECT * FROM suppliers WHERE id = $1', [
        params.id,
      ])
      if (!existing) return respond(404, { error: 'Fournisseur introuvable.' })
      const body = (await readJsonBody(request)) as Record<string, unknown>
      const t = now()
      await sql(
        `UPDATE suppliers SET name=$1, contact_name=$2, phone=$3, whatsapp=$4, email=$5, address=$6,
          city=$7, country=$8, note=$9, active=$10, updated_at=$11 WHERE id=$12`,
        [
          String(body.name ?? existing.name).trim(),
          String(body.contactName ?? existing.contact_name ?? '').trim(),
          String(body.phone ?? existing.phone ?? '').trim(),
          String(body.whatsapp ?? existing.whatsapp ?? '').trim(),
          String(body.email ?? existing.email ?? '').trim(),
          String(body.address ?? existing.address ?? '').trim(),
          String(body.city ?? existing.city ?? '').trim(),
          String(body.country ?? existing.country ?? '').trim(),
          body.note !== undefined
            ? typeof body.note === 'string'
              ? body.note.trim() || null
              : null
            : existing.note,
          body.active === false ? 0 : body.active === true ? 1 : existing.active,
          t,
          params.id,
        ],
      )
      await audit('update', 'supplier', params.id, 'Mise à jour fournisseur', authed)
      const row = (await sqlOne<Record<string, unknown>>('SELECT * FROM suppliers WHERE id = $1', [
        params.id,
      ]))!
      return respond(200, { supplier: { ...mapSupplier(row), stats: await supplierStats(params.id) } })
    }
  }

  // ——— Purchases ———
  if (method === 'GET' && pathname === '/api/purchases') {
    const url = new URL(request.url)
    const supplierId = url.searchParams.get('supplierId')
    const rows = supplierId
      ? await sql<Record<string, unknown>>(
          `SELECT * FROM purchases WHERE supplier_id = $1 ORDER BY purchase_date DESC, created_at DESC`,
          [supplierId],
        )
      : await sql<Record<string, unknown>>(
          `SELECT * FROM purchases ORDER BY purchase_date DESC, created_at DESC`,
        )
    return respond(200, { purchases: rows.map(mapPurchase) })
  }

  if (method === 'POST' && pathname === '/api/purchases') {
    if (!canEditFinance(authed.role)) return respond(403, { error: 'Accès refusé.' })
    const body = (await readJsonBody(request)) as Record<string, unknown>
    const supplier = await sqlOne<Record<string, unknown>>('SELECT * FROM suppliers WHERE id = $1', [
      body.supplierId,
    ])
    if (!supplier || !supplier.active) return respond(400, { error: 'Fournisseur invalide ou inactif.' })
    const purchaseDate = String(body.purchaseDate || now()).slice(0, 10)
    if (await isPeriodClosed(purchaseDate)) {
      return respond(400, { error: 'Période clôturée — opération impossible.' })
    }
    const itemsInput = Array.isArray(body.items) ? body.items : []
    if (!itemsInput.length) return respond(400, { error: 'Ajoutez au moins un produit.' })

    const items: {
      productId: string
      productName: string
      quantity: number
      unitCost: number
      lineTotal: number
    }[] = []
    let subtotal = 0
    for (const line of itemsInput as {
      productId?: string
      quantity?: number
      unitCost?: number
    }[]) {
      const product = await sqlOne<Record<string, unknown>>('SELECT * FROM products WHERE id = $1', [
        line.productId,
      ])
      if (!product) return respond(400, { error: 'Produit introuvable.' })
      const qty = Math.max(0, Math.round(Number(line.quantity) || 0))
      const unitCost = Math.max(0, Math.round(Number(line.unitCost) || 0))
      if (qty <= 0) return respond(400, { error: 'Quantité invalide.' })
      const lineTotal = qty * unitCost
      subtotal += lineTotal
      items.push({
        productId: String(product.id),
        productName: String(product.name),
        quantity: qty,
        unitCost,
        lineTotal,
      })
    }

    const discount = Math.max(0, Math.round(Number(body.discount) || 0))
    const shippingFee = Math.max(0, Math.round(Number(body.shippingFee) || 0))
    const otherFees = Math.max(0, Math.round(Number(body.otherFees) || 0))
    if (discount > subtotal) return respond(400, { error: 'Remise trop élevée.' })
    const total = Math.max(0, subtotal - discount) + shippingFee + otherFees
    const paymentTerms = String(body.paymentTerms || 'crédit')
    const initialPaid =
      paymentTerms === 'comptant'
        ? total
        : Math.min(total, Math.max(0, Math.round(Number(body.amountPaid) || 0)))
    const t = now()
    const seq = await nextSeq('purchase_sequence')
    const id = formatPurchaseId(seq)

    const attachmentName =
      typeof body.attachmentName === 'string' ? body.attachmentName.trim().slice(0, 120) : null
    const attachmentMime =
      typeof body.attachmentMime === 'string' ? body.attachmentMime.trim().slice(0, 80) : null
    let attachmentData: string | null = null
    if (typeof body.attachmentData === 'string' && body.attachmentData) {
      if (body.attachmentData.length > 180_000) {
        return respond(413, { error: 'Justificatif trop volumineux (max ~120 Ko).' })
      }
      attachmentData = body.attachmentData
    }

    await withTransaction(async (q) => {
      await q(
        `INSERT INTO purchases (
           id, supplier_id, supplier_name, invoice_ref, purchase_date, items_json, subtotal, discount,
           shipping_fee, other_fees, total, amount_paid, balance_due, payment_status, payment_terms,
           due_date, attachment_name, attachment_mime, attachment_data, status, note,
           created_by_id, created_by_name, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,'validé',$20,$21,$22,$23,$23)`,
        [
          id,
          supplier.id,
          supplier.name,
          String(body.invoiceRef || '').trim(),
          purchaseDate,
          JSON.stringify(items),
          subtotal,
          discount,
          shippingFee,
          otherFees,
          total,
          initialPaid,
          Math.max(0, total - initialPaid),
          paymentStatusFrom(total, initialPaid),
          paymentTerms,
          body.dueDate ? String(body.dueDate).slice(0, 10) : null,
          attachmentName,
          attachmentMime,
          attachmentData,
          typeof body.note === 'string' ? body.note.trim() || null : null,
          authed.id,
          authed.name,
          t,
        ],
      )

      for (const item of items) {
        const productRows = await q<Record<string, unknown>>('SELECT * FROM products WHERE id = $1', [
          item.productId,
        ])
        const product = productRows[0]!
        const prevQty = Number(product.quantity)
        const prevCost = Number(product.cost)
        const nextQty = prevQty + item.quantity
        const nextCost =
          nextQty > 0
            ? Math.round((prevQty * prevCost + item.quantity * item.unitCost) / nextQty)
            : item.unitCost
        await q('UPDATE products SET quantity = $1, cost = $2, updated_at = $3 WHERE id = $4', [
          nextQty,
          nextCost,
          t,
          item.productId,
        ])
        await q(
          `INSERT INTO movements (id, product_id, type, quantity, previous_quantity, new_quantity, note, related_purchase_id, created_at)
           VALUES ($1, $2, 'entrée', $3, $4, $5, $6, $7, $8)`,
          [
            newId('mov'),
            item.productId,
            item.quantity,
            prevQty,
            nextQty,
            `Achat ${id}`,
            id,
            t,
          ],
        )
      }

      if (initialPaid > 0) {
        const payId = formatPaymentId(await nextSeq('supplier_payment_sequence', q))
        let accountId: string | null = body.accountId ? String(body.accountId) : null
        let accountName: string | null = null
        if (accountId) {
          const acc = (
            await q<Record<string, unknown>>('SELECT * FROM treasury_accounts WHERE id = $1', [
              accountId,
            ])
          )[0]
          if (!acc) throw Object.assign(new Error('Compte trésorerie invalide.'), { status: 400 })
          accountName = String(acc.name)
        } else {
          const cash = (
            await q<Record<string, unknown>>(
              `SELECT * FROM treasury_accounts WHERE code = 'caisse' AND active = 1 LIMIT 1`,
            )
          )[0]
          if (cash) {
            accountId = String(cash.id)
            accountName = String(cash.name)
          }
        }
        const method = PAYMENT_METHODS.includes(String(body.paymentMethod))
          ? String(body.paymentMethod)
          : 'espèces'
        await q(
          `INSERT INTO supplier_payments (
             id, supplier_id, purchase_id, payment_date, amount, method, account_id, account_name,
             reference, note, status, created_by_id, created_by_name, created_at, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'validé',$11,$12,$13,$13)`,
          [
            payId,
            supplier.id,
            id,
            purchaseDate,
            initialPaid,
            method,
            accountId,
            accountName,
            String(body.paymentReference || '').trim(),
            'Paiement à l’enregistrement de l’achat',
            authed.id,
            authed.name,
            t,
          ],
        )
        if (accountId) {
          await q(
            `INSERT INTO treasury_transactions (
               id, account_id, tx_date, direction, amount, method, category, reference, note,
               related_purchase_id, related_payment_id, status, created_by_id, created_by_name, created_at, updated_at)
             VALUES ($1,$2,$3,'sortie',$4,$5,'paiement_fournisseur',$6,$7,$8,$9,'validé',$10,$11,$12,$12)`,
            [
              newId('ttx'),
              accountId,
              purchaseDate,
              initialPaid,
              method,
              payId,
              `Paiement fournisseur ${supplier.name}`,
              id,
              payId,
              authed.id,
              authed.name,
              t,
            ],
          )
        }
      }

      await audit('create', 'purchase', id, `Achat ${id} — ${total} FCFA`, authed, q)
    })

    const row = (await sqlOne<Record<string, unknown>>('SELECT * FROM purchases WHERE id = $1', [id]))!
    return respond(200, { purchase: mapPurchase(row) })
  }

  {
    const params = matchPath(pathname, '/api/purchases/:id/cancel')
    if (params && method === 'POST') {
      if (!canEditFinance(authed.role)) return respond(403, { error: 'Accès refusé.' })
      const purchase = await sqlOne<Record<string, unknown>>('SELECT * FROM purchases WHERE id = $1', [
        params.id,
      ])
      if (!purchase) return respond(404, { error: 'Achat introuvable.' })
      if (String(purchase.status) === 'annulé') {
        return respond(400, { error: 'Achat déjà annulé.' })
      }
      if (await isPeriodClosed(String(purchase.purchase_date))) {
        return respond(400, { error: 'Période clôturée — annulation impossible.' })
      }
      const body = (await readJsonBody(request)) as Record<string, unknown>
      const reason = String(body.reason || '').trim()
      if (!reason) return respond(400, { error: 'Justification d’annulation requise.' })
      const t = now()
      const items = JSON.parse(String(purchase.items_json || '[]')) as {
        productId: string
        quantity: number
      }[]

      await withTransaction(async (q) => {
        for (const item of items) {
          const productRows = await q<Record<string, unknown>>('SELECT * FROM products WHERE id = $1', [
            item.productId,
          ])
          const product = productRows[0]
          if (!product) continue
          const prev = Number(product.quantity)
          if (prev < item.quantity) {
            throw Object.assign(
              new Error(`Stock insuffisant pour inverser l’achat (${product.name}).`),
              { status: 400 },
            )
          }
          const nextQty = prev - item.quantity
          await q('UPDATE products SET quantity = $1, updated_at = $2 WHERE id = $3', [
            nextQty,
            t,
            item.productId,
          ])
          await q(
            `INSERT INTO movements (id, product_id, type, quantity, previous_quantity, new_quantity, note, related_purchase_id, created_at)
             VALUES ($1, $2, 'sortie', $3, $4, $5, $6, $7, $8)`,
            [
              newId('mov'),
              item.productId,
              item.quantity,
              prev,
              nextQty,
              `Annulation achat ${purchase.id}`,
              purchase.id,
              t,
            ],
          )
        }

        await q(
          `UPDATE purchases SET status='annulé', cancelled_at=$1, cancelled_by_id=$2, cancelled_by_name=$3,
            cancel_reason=$4, updated_at=$1 WHERE id=$5`,
          [t, authed.id, authed.name, reason, purchase.id],
        )

        const payments = await q<Record<string, unknown>>(
          `SELECT * FROM supplier_payments WHERE purchase_id = $1 AND status = 'validé'`,
          [purchase.id],
        )
        for (const pay of payments) {
          await q(
            `UPDATE supplier_payments SET status='annulé', cancelled_at=$1, cancelled_by_id=$2,
              cancelled_by_name=$3, cancel_reason=$4, updated_at=$1 WHERE id=$5`,
            [t, authed.id, authed.name, `Annulation achat: ${reason}`, pay.id],
          )
          await q(
            `UPDATE treasury_transactions SET status='annulé', cancelled_at=$1, cancelled_by_id=$2,
              cancelled_by_name=$3, cancel_reason=$4, updated_at=$1
             WHERE related_payment_id = $5 AND status = 'validé'`,
            [t, authed.id, authed.name, `Annulation achat: ${reason}`, pay.id],
          )
        }
        await audit('cancel', 'purchase', String(purchase.id), reason, authed, q)
      })

      const row = (await sqlOne<Record<string, unknown>>('SELECT * FROM purchases WHERE id = $1', [
        params.id,
      ]))!
      return respond(200, { purchase: mapPurchase(row) })
    }
  }

  // ——— Supplier payments ———
  if (method === 'GET' && pathname === '/api/finance/supplier-payments') {
    const rows = await sql<Record<string, unknown>>(
      `SELECT * FROM supplier_payments ORDER BY payment_date DESC, created_at DESC`,
    )
    return respond(200, { payments: rows.map(mapPayment) })
  }

  if (method === 'POST' && pathname === '/api/finance/supplier-payments') {
    if (!canEditFinance(authed.role)) return respond(403, { error: 'Accès refusé.' })
    const body = (await readJsonBody(request)) as Record<string, unknown>
    const purchase = await sqlOne<Record<string, unknown>>('SELECT * FROM purchases WHERE id = $1', [
      body.purchaseId,
    ])
    if (!purchase || String(purchase.status) !== 'validé') {
      return respond(400, { error: 'Achat invalide.' })
    }
    if (await isPeriodClosed(String(body.paymentDate || purchase.purchase_date))) {
      return respond(400, { error: 'Période clôturée.' })
    }
    const amount = Math.max(0, Math.round(Number(body.amount) || 0))
    if (amount <= 0) return respond(400, { error: 'Montant invalide.' })
    const balance = Number(purchase.balance_due || 0)
    if (amount > balance + 0.01) {
      return respond(400, { error: `Montant supérieur au solde dû (${balance} FCFA).` })
    }
    const methodPay = PAYMENT_METHODS.includes(String(body.method))
      ? String(body.method)
      : 'espèces'
    const account = body.accountId
      ? await sqlOne<Record<string, unknown>>('SELECT * FROM treasury_accounts WHERE id = $1', [
          body.accountId,
        ])
      : await sqlOne<Record<string, unknown>>(
          `SELECT * FROM treasury_accounts WHERE code = 'caisse' AND active = 1 LIMIT 1`,
        )
    if (!account) return respond(400, { error: 'Compte trésorerie requis.' })
    const t = now()
    const paymentDate = String(body.paymentDate || now()).slice(0, 10)
    const payId = formatPaymentId(await nextSeq('supplier_payment_sequence'))

    await withTransaction(async (q) => {
      await q(
        `INSERT INTO supplier_payments (
           id, supplier_id, purchase_id, payment_date, amount, method, account_id, account_name,
           reference, note, status, created_by_id, created_by_name, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'validé',$11,$12,$13,$13)`,
        [
          payId,
          purchase.supplier_id,
          purchase.id,
          paymentDate,
          amount,
          methodPay,
          account.id,
          account.name,
          String(body.reference || '').trim(),
          typeof body.note === 'string' ? body.note.trim() || null : null,
          authed.id,
          authed.name,
          t,
        ],
      )
      await q(
        `INSERT INTO treasury_transactions (
           id, account_id, tx_date, direction, amount, method, category, reference, note,
           related_purchase_id, related_payment_id, status, created_by_id, created_by_name, created_at, updated_at)
         VALUES ($1,$2,$3,'sortie',$4,$5,'paiement_fournisseur',$6,$7,$8,$9,'validé',$10,$11,$12,$12)`,
        [
          newId('ttx'),
          account.id,
          paymentDate,
          amount,
          methodPay,
          payId,
          `Règlement ${purchase.id}`,
          purchase.id,
          payId,
          authed.id,
          authed.name,
          t,
        ],
      )
      await refreshPurchasePaid(String(purchase.id), q)
      await audit('create', 'supplier_payment', payId, `${amount} FCFA`, authed, q)
    })

    const row = (await sqlOne<Record<string, unknown>>('SELECT * FROM supplier_payments WHERE id = $1', [
      payId,
    ]))!
    const updatedPurchase = (await sqlOne<Record<string, unknown>>(
      'SELECT * FROM purchases WHERE id = $1',
      [purchase.id],
    ))!
    return respond(200, { payment: mapPayment(row), purchase: mapPurchase(updatedPurchase) })
  }

  // ——— Expenses ———
  if (method === 'GET' && pathname === '/api/expenses/categories') {
    const rows = await sql<Record<string, unknown>>(
      `SELECT * FROM expense_categories ORDER BY kind ASC, name ASC`,
    )
    return respond(200, {
      categories: rows.map((r) => ({
        id: String(r.id),
        name: String(r.name),
        kind: String(r.kind),
        active: Boolean(r.active),
        createdAt: String(r.created_at),
      })),
    })
  }

  if (method === 'POST' && pathname === '/api/expenses/categories') {
    if (!canEditFinance(authed.role)) return respond(403, { error: 'Accès refusé.' })
    const body = (await readJsonBody(request)) as Record<string, unknown>
    const name = String(body.name || '').trim()
    if (!name) return respond(400, { error: 'Nom de catégorie requis.' })
    const kind = body.kind === 'fixe' ? 'fixe' : 'variable'
    const id = newId('xcat')
    const t = now()
    await sql(
      `INSERT INTO expense_categories (id, name, kind, active, created_at) VALUES ($1,$2,$3,1,$4)`,
      [id, name, kind, t],
    )
    return respond(200, {
      category: { id, name, kind, active: true, createdAt: t },
    })
  }

  if (method === 'GET' && pathname === '/api/expenses') {
    const rows = await sql<Record<string, unknown>>(
      `SELECT * FROM expenses ORDER BY expense_date DESC, created_at DESC`,
    )
    return respond(200, { expenses: rows.map(mapExpense) })
  }

  if (method === 'POST' && pathname === '/api/expenses') {
    if (!canEditFinance(authed.role)) return respond(403, { error: 'Accès refusé.' })
    const body = (await readJsonBody(request)) as Record<string, unknown>
    const category = await sqlOne<Record<string, unknown>>(
      'SELECT * FROM expense_categories WHERE id = $1',
      [body.categoryId],
    )
    if (!category) return respond(400, { error: 'Catégorie invalide.' })
    const amount = Math.max(0, Math.round(Number(body.amount) || 0))
    if (amount <= 0) return respond(400, { error: 'Montant invalide.' })
    const label = String(body.label || '').trim()
    if (!label) return respond(400, { error: 'Désignation requise.' })
    const expenseDate = String(body.expenseDate || now()).slice(0, 10)
    if (await isPeriodClosed(expenseDate)) {
      return respond(400, { error: 'Période clôturée.' })
    }
    const methodPay = PAYMENT_METHODS.includes(String(body.method))
      ? String(body.method)
      : 'espèces'
    const account = body.accountId
      ? await sqlOne<Record<string, unknown>>('SELECT * FROM treasury_accounts WHERE id = $1', [
          body.accountId,
        ])
      : await sqlOne<Record<string, unknown>>(
          `SELECT * FROM treasury_accounts WHERE code = 'caisse' AND active = 1 LIMIT 1`,
        )
    if (!account) return respond(400, { error: 'Compte trésorerie requis.' })
    const t = now()
    const id = formatExpenseId(await nextSeq('expense_sequence'))
    let attachmentData: string | null = null
    if (typeof body.attachmentData === 'string' && body.attachmentData) {
      if (body.attachmentData.length > 180_000) {
        return respond(413, { error: 'Justificatif trop volumineux.' })
      }
      attachmentData = body.attachmentData
    }

    await withTransaction(async (q) => {
      await q(
        `INSERT INTO expenses (
           id, expense_date, category_id, category_name, label, beneficiary, amount, method,
           account_id, account_name, attachment_name, attachment_mime, attachment_data, note, status,
           created_by_id, created_by_name, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'validé',$15,$16,$17,$17)`,
        [
          id,
          expenseDate,
          category.id,
          category.name,
          label,
          String(body.beneficiary || '').trim(),
          amount,
          methodPay,
          account.id,
          account.name,
          typeof body.attachmentName === 'string' ? body.attachmentName.trim() || null : null,
          typeof body.attachmentMime === 'string' ? body.attachmentMime.trim() || null : null,
          attachmentData,
          typeof body.note === 'string' ? body.note.trim() || null : null,
          authed.id,
          authed.name,
          t,
        ],
      )
      await q(
        `INSERT INTO treasury_transactions (
           id, account_id, tx_date, direction, amount, method, category, reference, note,
           related_expense_id, status, created_by_id, created_by_name, created_at, updated_at)
         VALUES ($1,$2,$3,'sortie',$4,$5,'dépense',$6,$7,$8,'validé',$9,$10,$11,$11)`,
        [
          newId('ttx'),
          account.id,
          expenseDate,
          amount,
          methodPay,
          id,
          label,
          id,
          authed.id,
          authed.name,
          t,
        ],
      )
      await audit('create', 'expense', id, `${label} — ${amount} FCFA`, authed, q)
    })

    const row = (await sqlOne<Record<string, unknown>>('SELECT * FROM expenses WHERE id = $1', [id]))!
    return respond(200, { expense: mapExpense(row) })
  }

  {
    const params = matchPath(pathname, '/api/expenses/:id/cancel')
    if (params && method === 'POST') {
      if (!canEditFinance(authed.role)) return respond(403, { error: 'Accès refusé.' })
      const expense = await sqlOne<Record<string, unknown>>('SELECT * FROM expenses WHERE id = $1', [
        params.id,
      ])
      if (!expense) return respond(404, { error: 'Dépense introuvable.' })
      if (String(expense.status) === 'annulé') return respond(400, { error: 'Déjà annulée.' })
      if (await isPeriodClosed(String(expense.expense_date))) {
        return respond(400, { error: 'Période clôturée.' })
      }
      const body = (await readJsonBody(request)) as Record<string, unknown>
      const reason = String(body.reason || '').trim()
      if (!reason) return respond(400, { error: 'Justification requise.' })
      const t = now()
      await withTransaction(async (q) => {
        await q(
          `UPDATE expenses SET status='annulé', cancelled_at=$1, cancelled_by_id=$2, cancelled_by_name=$3,
            cancel_reason=$4, updated_at=$1 WHERE id=$5`,
          [t, authed.id, authed.name, reason, expense.id],
        )
        await q(
          `UPDATE treasury_transactions SET status='annulé', cancelled_at=$1, cancelled_by_id=$2,
            cancelled_by_name=$3, cancel_reason=$4, updated_at=$1
           WHERE related_expense_id = $5 AND status = 'validé'`,
          [t, authed.id, authed.name, reason, expense.id],
        )
        await audit('cancel', 'expense', String(expense.id), reason, authed, q)
      })
      const row = (await sqlOne<Record<string, unknown>>('SELECT * FROM expenses WHERE id = $1', [
        params.id,
      ]))!
      return respond(200, { expense: mapExpense(row) })
    }
  }

  // ——— Treasury ———
  if (method === 'GET' && pathname === '/api/treasury/accounts') {
    const rows = await sql<Record<string, unknown>>(
      `SELECT * FROM treasury_accounts ORDER BY kind ASC, name ASC`,
    )
    const accounts = []
    for (const r of rows) {
      accounts.push(mapAccount(r, await accountBalance(String(r.id), Number(r.opening_balance || 0))))
    }
    return respond(200, { accounts })
  }

  if (method === 'GET' && pathname === '/api/treasury/transactions') {
    const rows = await sql<Record<string, unknown>>(
      `SELECT * FROM treasury_transactions ORDER BY tx_date DESC, created_at DESC LIMIT 500`,
    )
    return respond(200, { transactions: rows.map(mapTx) })
  }

  if (method === 'POST' && pathname === '/api/treasury/transfer') {
    if (!canEditFinance(authed.role)) return respond(403, { error: 'Accès refusé.' })
    const body = (await readJsonBody(request)) as Record<string, unknown>
    const from = await sqlOne<Record<string, unknown>>('SELECT * FROM treasury_accounts WHERE id = $1', [
      body.fromAccountId,
    ])
    const to = await sqlOne<Record<string, unknown>>('SELECT * FROM treasury_accounts WHERE id = $1', [
      body.toAccountId,
    ])
    if (!from || !to) return respond(400, { error: 'Comptes invalides.' })
    if (from.id === to.id) return respond(400, { error: 'Comptes identiques.' })
    const amount = Math.max(0, Math.round(Number(body.amount) || 0))
    if (amount <= 0) return respond(400, { error: 'Montant invalide.' })
    const txDate = String(body.txDate || now()).slice(0, 10)
    if (await isPeriodClosed(txDate)) return respond(400, { error: 'Période clôturée.' })
    const bal = await accountBalance(String(from.id), Number(from.opening_balance || 0))
    if (amount > bal) return respond(400, { error: 'Solde insuffisant sur le compte source.' })
    const t = now()
    const groupId = newId('xfer')
    await withTransaction(async (q) => {
      await q(
        `INSERT INTO treasury_transactions (
           id, account_id, tx_date, direction, amount, method, category, reference, note,
           transfer_group_id, status, created_by_id, created_by_name, created_at, updated_at)
         VALUES ($1,$2,$3,'sortie',$4,'transfert','transfert_interne',$5,$6,$7,'validé',$8,$9,$10,$10)`,
        [
          newId('ttx'),
          from.id,
          txDate,
          amount,
          groupId,
          `Vers ${to.name}`,
          groupId,
          authed.id,
          authed.name,
          t,
        ],
      )
      await q(
        `INSERT INTO treasury_transactions (
           id, account_id, tx_date, direction, amount, method, category, reference, note,
           transfer_group_id, status, created_by_id, created_by_name, created_at, updated_at)
         VALUES ($1,$2,$3,'entrée',$4,'transfert','transfert_interne',$5,$6,$7,'validé',$8,$9,$10,$10)`,
        [
          newId('ttx'),
          to.id,
          txDate,
          amount,
          groupId,
          `Depuis ${from.name}`,
          groupId,
          authed.id,
          authed.name,
          t,
        ],
      )
      await audit(
        'transfer',
        'treasury',
        groupId,
        `${amount} FCFA ${from.name} → ${to.name}`,
        authed,
        q,
      )
    })
    return respond(200, { ok: true, transferGroupId: groupId })
  }

  if (method === 'POST' && pathname === '/api/treasury/manual') {
    if (!canEditFinance(authed.role)) return respond(403, { error: 'Accès refusé.' })
    const body = (await readJsonBody(request)) as Record<string, unknown>
    const account = await sqlOne<Record<string, unknown>>('SELECT * FROM treasury_accounts WHERE id = $1', [
      body.accountId,
    ])
    if (!account) return respond(400, { error: 'Compte invalide.' })
    const direction = body.direction === 'sortie' ? 'sortie' : 'entrée'
    const amount = Math.max(0, Math.round(Number(body.amount) || 0))
    if (amount <= 0) return respond(400, { error: 'Montant invalide.' })
    const txDate = String(body.txDate || now()).slice(0, 10)
    if (await isPeriodClosed(txDate)) return respond(400, { error: 'Période clôturée.' })
    if (direction === 'sortie') {
      const bal = await accountBalance(String(account.id), Number(account.opening_balance || 0))
      if (amount > bal) return respond(400, { error: 'Solde insuffisant.' })
    }
    const t = now()
    const id = newId('ttx')
    await sql(
      `INSERT INTO treasury_transactions (
         id, account_id, tx_date, direction, amount, method, category, reference, note,
         status, created_by_id, created_by_name, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,'manuel',$7,$8,'validé',$9,$10,$11,$11)`,
      [
        id,
        account.id,
        txDate,
        direction,
        amount,
        String(body.method || ''),
        String(body.reference || '').trim(),
        typeof body.note === 'string' ? body.note.trim() || null : null,
        authed.id,
        authed.name,
        t,
      ],
    )
    await audit('create', 'treasury_tx', id, `${direction} ${amount}`, authed)
    const row = (await sqlOne<Record<string, unknown>>(
      'SELECT * FROM treasury_transactions WHERE id = $1',
      [id],
    ))!
    return respond(200, { transaction: mapTx(row) })
  }

  if (method === 'POST' && pathname === '/api/treasury/reconcile') {
    if (!canEditFinance(authed.role)) return respond(403, { error: 'Accès refusé.' })
    const body = (await readJsonBody(request)) as Record<string, unknown>
    const account = await sqlOne<Record<string, unknown>>('SELECT * FROM treasury_accounts WHERE id = $1', [
      body.accountId,
    ])
    if (!account) return respond(400, { error: 'Compte invalide.' })
    const theoretical = await accountBalance(String(account.id), Number(account.opening_balance || 0))
    const actual = Math.round(Number(body.actualBalance) || 0)
    const variance = actual - theoretical
    const id = newId('rec')
    const t = now()
    await sql(
      `INSERT INTO cash_reconciliations (
         id, account_id, recon_date, theoretical_balance, actual_balance, variance, note,
         created_by_id, created_by_name, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [
        id,
        account.id,
        String(body.reconDate || now()).slice(0, 10),
        theoretical,
        actual,
        variance,
        typeof body.note === 'string' ? body.note.trim() || null : null,
        authed.id,
        authed.name,
        t,
      ],
    )
    await audit('reconcile', 'treasury', String(account.id), `Écart ${variance}`, authed)
    return respond(200, {
      reconciliation: {
        id,
        accountId: account.id,
        theoreticalBalance: theoretical,
        actualBalance: actual,
        variance,
      },
    })
  }

  // ——— Delivery costs ———
  {
    const params = matchPath(pathname, '/api/finance/deliveries/:id/costs')
    if (params && method === 'PATCH') {
      if (!canEditFinance(authed.role)) return respond(403, { error: 'Accès refusé.' })
      const delivery = await sqlOne<Record<string, unknown>>('SELECT * FROM deliveries WHERE id = $1', [
        params.id,
      ])
      if (!delivery) return respond(404, { error: 'Livraison introuvable.' })
      const body = (await readJsonBody(request)) as Record<string, unknown>
      const courierCost = Math.max(0, Math.round(Number(body.courierCost) || 0))
      const extraFees = Math.max(0, Math.round(Number(body.extraFees) || 0))
      const settlement = ['non_réglé', 'partiel', 'réglé'].includes(String(body.courierSettlementStatus))
        ? String(body.courierSettlementStatus)
        : String(delivery.courier_settlement_status || 'non_réglé')
      const t = now()
      await sql(
        `UPDATE deliveries SET courier_cost=$1, extra_fees=$2, courier_settlement_status=$3,
          courier_settled_at=CASE WHEN $3='réglé' THEN COALESCE(courier_settled_at, $4) ELSE courier_settled_at END,
          courier_settled_by_id=CASE WHEN $3='réglé' THEN COALESCE(courier_settled_by_id, $5) ELSE courier_settled_by_id END,
          courier_settled_by_name=CASE WHEN $3='réglé' THEN COALESCE(courier_settled_by_name, $6) ELSE courier_settled_by_name END,
          updated_at=$4
         WHERE id=$7`,
        [courierCost, extraFees, settlement, t, authed.id, authed.name, params.id],
      )
      const billed = Number(delivery.delivery_fee || 0)
      return respond(200, {
        deliveryId: params.id,
        deliveryFeeBilled: billed,
        courierCost,
        extraFees,
        deliveryMargin: billed - courierCost - extraFees,
        courierSettlementStatus: settlement,
      })
    }
  }

  // ——— Closures ———
  if (method === 'GET' && pathname === '/api/finance/closures') {
    const rows = await sql<Record<string, unknown>>(
      `SELECT * FROM finance_closures ORDER BY closed_at DESC`,
    )
    return respond(200, {
      closures: rows.map((r) => ({
        id: String(r.id),
        periodType: String(r.period_type),
        periodKey: String(r.period_key),
        closedAt: String(r.closed_at),
        closedByName: r.closed_by_name ? String(r.closed_by_name) : undefined,
        note: r.note ? String(r.note) : undefined,
      })),
    })
  }

  if (method === 'POST' && pathname === '/api/finance/closures') {
    if (authed.role !== 'superadmin' && authed.role !== 'admin') {
      return respond(403, { error: 'Clôture réservée à l’admin.' })
    }
    const body = (await readJsonBody(request)) as Record<string, unknown>
    const periodType = body.periodType === 'year' ? 'year' : 'month'
    const periodKey = String(body.periodKey || '').trim()
    if (!periodKey) return respond(400, { error: 'Période requise (YYYY ou YYYY-MM).' })
    const id = newId('cls')
    const t = now()
    try {
      await sql(
        `INSERT INTO finance_closures (id, period_type, period_key, closed_at, closed_by_id, closed_by_name, note)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [
          id,
          periodType,
          periodKey,
          t,
          authed.id,
          authed.name,
          typeof body.note === 'string' ? body.note.trim() || null : null,
        ],
      )
    } catch {
      return respond(400, { error: 'Cette période est déjà clôturée.' })
    }
    await audit('close', 'closure', id, `${periodType} ${periodKey}`, authed)
    return respond(200, { ok: true, id })
  }

  // ——— Dashboard / reports ———
  if (method === 'GET' && pathname === '/api/finance/dashboard') {
    const url = new URL(request.url)
    const from = (url.searchParams.get('from') || now().slice(0, 10)).slice(0, 10)
    const to = (url.searchParams.get('to') || now().slice(0, 10)).slice(0, 10)
    const toExclusive = new Date(`${to}T00:00:00.000Z`)
    toExclusive.setUTCDate(toExclusive.getUTCDate() + 1)
    const toNext = toExclusive.toISOString()

    const sales = await sql<Record<string, unknown>>(
      `SELECT * FROM sales WHERE status = 'payée'
       AND COALESCE(paid_at, created_at) >= $1 AND COALESCE(paid_at, created_at) < $2`,
      [from, toNext],
    )
    const purchases = await sql<Record<string, unknown>>(
      `SELECT * FROM purchases WHERE status = 'validé'
       AND purchase_date >= $1 AND purchase_date <= $2`,
      [from, to],
    )
    const expenses = await sql<Record<string, unknown>>(
      `SELECT * FROM expenses WHERE status = 'validé'
       AND expense_date >= $1 AND expense_date <= $2`,
      [from, to],
    )
    const deliveries = await sql<Record<string, unknown>>(
      `SELECT * FROM deliveries
       WHERE created_at >= $1 AND created_at < $2`,
      [from, toNext],
    )
    const debtRow = await sqlOne<{ due: string | number }>(
      `SELECT COALESCE(SUM(balance_due), 0) AS due FROM purchases WHERE status = 'validé'`,
    )
    const accounts = await sql<Record<string, unknown>>(
      `SELECT * FROM treasury_accounts WHERE active = 1`,
    )
    let treasuryBalance = 0
    for (const a of accounts) {
      treasuryBalance += await accountBalance(String(a.id), Number(a.opening_balance || 0))
    }

    let revenue = 0
    let cogs = 0
    let unitsSold = 0
    const revenueByMethod: Record<string, number> = {}
    for (const s of sales) {
      const total = Number(s.total || 0)
      revenue += total
      const method = String(s.payment_method || 'autres')
      revenueByMethod[method] = (revenueByMethod[method] || 0) + total
      const items = JSON.parse(String(s.items_json || '[]')) as {
        productId?: string
        quantity?: number
        unitPrice?: number
      }[]
      for (const item of items) {
        const qty = Number(item.quantity || 0)
        unitsSold += qty
        const product = item.productId
          ? await sqlOne<{ cost: string | number }>('SELECT cost FROM products WHERE id = $1', [
              item.productId,
            ])
          : null
        cogs += qty * Number(product?.cost || 0)
      }
    }

    const purchaseTotal = purchases.reduce((sum, p) => sum + Number(p.total || 0), 0)
    const supplierPaid = purchases.reduce((sum, p) => sum + Number(p.amount_paid || 0), 0)
    const expenseTotal = expenses.reduce((sum, e) => sum + Number(e.amount || 0), 0)
    const deliveryFeesBilled = deliveries.reduce((sum, d) => sum + Number(d.delivery_fee || 0), 0)
    const deliveryCosts = deliveries.reduce(
      (sum, d) => sum + Number(d.courier_cost || 0) + Number(d.extra_fees || 0),
      0,
    )
    const grossMargin = revenue - cogs
    const estimatedResult = grossMargin - expenseTotal - deliveryCosts

    const expensesByCategoryMap = new Map<string, number>()
    for (const e of expenses) {
      const name = String(e.category_name || 'Autres')
      expensesByCategoryMap.set(name, (expensesByCategoryMap.get(name) || 0) + Number(e.amount || 0))
    }

    // Daily series within range (cap 92 days)
    const series: {
      key: string
      revenue: number
      expenses: number
      purchases: number
      result: number
    }[] = []
    const start = new Date(from + 'T00:00:00')
    const end = new Date(to + 'T00:00:00')
    const dayMs = 86400000
    const days = Math.min(92, Math.max(1, Math.round((end.getTime() - start.getTime()) / dayMs) + 1))
    for (let i = 0; i < days; i++) {
      const d = new Date(start.getTime() + i * dayMs)
      const key = d.toISOString().slice(0, 10)
      const dayRevenue = sales
        .filter((s) => String(s.paid_at || s.created_at).slice(0, 10) === key)
        .reduce((sum, s) => sum + Number(s.total || 0), 0)
      const dayExpenses = expenses
        .filter((e) => String(e.expense_date).slice(0, 10) === key)
        .reduce((sum, e) => sum + Number(e.amount || 0), 0)
      const dayPurchases = purchases
        .filter((p) => String(p.purchase_date).slice(0, 10) === key)
        .reduce((sum, p) => sum + Number(p.total || 0), 0)
      series.push({
        key,
        revenue: dayRevenue,
        expenses: dayExpenses,
        purchases: dayPurchases,
        result: dayRevenue - dayExpenses,
      })
    }

    return respond(200, {
      dashboard: {
        period: { from, to },
        revenue,
        purchases: purchaseTotal,
        expenses: expenseTotal,
        collections: revenue,
        deliveryFeesBilled,
        deliveryCosts,
        deliveryMargin: deliveryFeesBilled - deliveryCosts,
        supplierDebt: Number(debtRow?.due || 0),
        treasuryBalance,
        cogs,
        grossMargin,
        estimatedResult,
        salesCount: sales.length,
        unitsSold,
        supplierPaid,
        revenueByMethod,
        expensesByCategory: [...expensesByCategoryMap.entries()].map(([name, total]) => ({
          name,
          total,
        })),
        series,
      },
    })
  }

  if (method === 'GET' && pathname === '/api/finance/audit') {
    const rows = await sql<Record<string, unknown>>(
      `SELECT * FROM finance_audit_log ORDER BY created_at DESC LIMIT 200`,
    )
    return respond(200, {
      entries: rows.map((r) => ({
        id: String(r.id),
        action: String(r.action),
        entityType: String(r.entity_type),
        entityId: String(r.entity_id),
        detail: r.detail ? String(r.detail) : undefined,
        userName: r.user_name ? String(r.user_name) : undefined,
        createdAt: String(r.created_at),
      })),
    })
  }

  return respond(404, { error: 'Not found.' })
}
