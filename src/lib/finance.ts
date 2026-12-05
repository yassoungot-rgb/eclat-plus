/** Shared finance labels & helpers (FCFA / XOF). */

export type SupplierPaymentMethod =
  | 'espèces'
  | 'orange_money'
  | 'mtn_money'
  | 'moov_money'
  | 'wave'
  | 'virement'
  | 'chèque'

export type PurchasePaymentStatus = 'impayé' | 'partiel' | 'payé'
export type PurchasePaymentTerms = 'comptant' | 'partiel' | 'crédit'
export type CourierSettlementStatus = 'non_réglé' | 'partiel' | 'réglé'

export const SUPPLIER_PAYMENT_METHODS: Record<SupplierPaymentMethod, string> = {
  espèces: 'Espèces',
  orange_money: 'Orange Money',
  mtn_money: 'MTN Money',
  moov_money: 'Moov Money',
  wave: 'Wave',
  virement: 'Virement bancaire',
  chèque: 'Chèque',
}

export const PURCHASE_PAYMENT_STATUS_LABELS: Record<PurchasePaymentStatus, string> = {
  impayé: 'Impayé',
  partiel: 'Partiel',
  payé: 'Payé',
}

export const PURCHASE_TERMS_LABELS: Record<PurchasePaymentTerms, string> = {
  comptant: 'Paiement comptant',
  partiel: 'Paiement partiel',
  crédit: 'Paiement à crédit',
}

export const COURIER_SETTLEMENT_LABELS: Record<CourierSettlementStatus, string> = {
  non_réglé: 'Non réglé',
  partiel: 'Partiel',
  réglé: 'Réglé',
}

export const DEFAULT_EXPENSE_CATEGORIES: { name: string; kind: 'fixe' | 'variable' }[] = [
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

export const DEFAULT_TREASURY_ACCOUNTS: { code: string; name: string; kind: string }[] = [
  { code: 'caisse', name: 'Caisse physique', kind: 'caisse' },
  { code: 'orange_money', name: 'Orange Money', kind: 'mobile' },
  { code: 'mtn_money', name: 'MTN Money', kind: 'mobile' },
  { code: 'moov_money', name: 'Moov Money', kind: 'mobile' },
  { code: 'wave', name: 'Wave', kind: 'mobile' },
  { code: 'banque', name: 'Compte bancaire', kind: 'banque' },
]

export interface Supplier {
  id: string
  code: string
  name: string
  contactName: string
  phone: string
  whatsapp: string
  email: string
  address: string
  city: string
  country: string
  note?: string
  active: boolean
  createdAt: string
  updatedAt: string
  stats?: SupplierStats
}

export interface SupplierStats {
  purchaseCount: number
  purchaseTotal: number
  paidTotal: number
  balanceDue: number
  lastPurchaseAt?: string
}

export interface PurchaseItem {
  productId: string
  productName: string
  quantity: number
  unitCost: number
  lineTotal: number
}

export interface Purchase {
  id: string
  supplierId: string
  supplierName: string
  invoiceRef: string
  purchaseDate: string
  items: PurchaseItem[]
  subtotal: number
  discount: number
  shippingFee: number
  otherFees: number
  total: number
  amountPaid: number
  balanceDue: number
  paymentStatus: PurchasePaymentStatus
  paymentTerms: PurchasePaymentTerms
  dueDate?: string
  attachmentName?: string
  attachmentMime?: string
  hasAttachment?: boolean
  status: 'validé' | 'annulé'
  note?: string
  createdById?: string
  createdByName?: string
  cancelledAt?: string
  cancelReason?: string
  createdAt: string
  updatedAt: string
}

export interface SupplierPayment {
  id: string
  supplierId: string
  purchaseId?: string
  paymentDate: string
  amount: number
  method: SupplierPaymentMethod
  accountId?: string
  accountName?: string
  reference: string
  note?: string
  status: 'validé' | 'annulé'
  createdById?: string
  createdByName?: string
  cancelReason?: string
  createdAt: string
  updatedAt: string
}

export interface ExpenseCategory {
  id: string
  name: string
  kind: 'fixe' | 'variable'
  active: boolean
  createdAt: string
}

export interface Expense {
  id: string
  expenseDate: string
  categoryId: string
  categoryName: string
  label: string
  beneficiary: string
  amount: number
  method: SupplierPaymentMethod
  accountId?: string
  accountName?: string
  attachmentName?: string
  hasAttachment?: boolean
  note?: string
  status: 'validé' | 'annulé'
  createdById?: string
  createdByName?: string
  cancelReason?: string
  createdAt: string
  updatedAt: string
}

export interface TreasuryAccount {
  id: string
  code: string
  name: string
  kind: string
  openingBalance: number
  balance: number
  active: boolean
  createdAt: string
  updatedAt: string
}

export interface TreasuryTransaction {
  id: string
  accountId: string
  txDate: string
  direction: 'entrée' | 'sortie' | 'transfert'
  amount: number
  method: string
  category: string
  reference: string
  note?: string
  relatedSaleId?: string
  relatedPurchaseId?: string
  relatedPaymentId?: string
  relatedExpenseId?: string
  relatedDeliveryId?: string
  transferGroupId?: string
  status: 'validé' | 'annulé'
  createdById?: string
  createdByName?: string
  createdAt: string
  updatedAt: string
}

export interface FinanceDashboard {
  period: { from: string; to: string }
  revenue: number
  purchases: number
  expenses: number
  collections: number
  deliveryFeesBilled: number
  deliveryCosts: number
  deliveryMargin: number
  supplierDebt: number
  treasuryBalance: number
  cogs: number
  grossMargin: number
  estimatedResult: number
  salesCount: number
  unitsSold: number
  supplierPaid: number
  revenueByMethod: Record<string, number>
  expensesByCategory: { name: string; total: number }[]
  series: { key: string; revenue: number; expenses: number; purchases: number; result: number }[]
}

export function paymentStatusFrom(total: number, paid: number): PurchasePaymentStatus {
  if (paid <= 0) return 'impayé'
  if (paid + 0.0001 >= total) return 'payé'
  return 'partiel'
}

export function downloadCsv(filename: string, rows: (string | number)[][]) {
  const escape = (v: string | number) => {
    const s = String(v ?? '')
    if (/[;"\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`
    return s
  }
  const body = rows.map((r) => r.map(escape).join(';')).join('\n')
  const blob = new Blob(['\ufeff' + body], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export function printFinanceReport(title: string, htmlBody: string) {
  const w = window.open('', '_blank', 'noopener,noreferrer,width=900,height=700')
  if (!w) return
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"/><title>${title}</title>
    <style>
      body{font-family:Manrope,system-ui,sans-serif;padding:24px;color:#111}
      h1{font-size:1.25rem;margin:0 0 .25rem}
      .meta{color:#555;font-size:.85rem;margin-bottom:1rem}
      table{width:100%;border-collapse:collapse;margin-top:1rem}
      th,td{border:1px solid #ddd;padding:6px 8px;text-align:left;font-size:.9rem}
      th{background:#f5f5f5}
      .tot{font-weight:700}
      @media print{button{display:none}}
    </style></head><body>
    <h1>ECLAT-PLUS — ${title}</h1>
    <div class="meta">Généré le ${new Date().toLocaleString('fr-FR')}</div>
    ${htmlBody}
    <p style="margin-top:1.5rem"><button onclick="window.print()">Imprimer / PDF</button></p>
    </body></html>`)
  w.document.close()
}
