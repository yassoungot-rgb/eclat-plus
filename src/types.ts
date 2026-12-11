export type ProductCategory = 'soins' | 'maquillage' | 'parfum' | 'cheveux' | 'corps' | 'autre'
export type SaleStatus = 'en_attente' | 'payée' | 'annulée'
export type DeliveryStatus =
  | 'en_préparation'
  | 'expédiée'
  | 'en_transit'
  | 'livrée'
  | 'non_livrée'
  | 'annulée'
export type PaymentMethod =
  | 'espèces'
  | 'mobile_money'
  | 'wave'
  | 'carte'
  | 'crédit'
  | 'payer_livraison'

export interface Product {
  id: string
  name: string
  brand: string
  category: ProductCategory
  sku: string
  price: number
  cost: number
  quantity: number
  lowStockThreshold: number
  unit: string
  createdAt: string
  updatedAt: string
}

export interface SaleItem {
  productId: string
  productName: string
  quantity: number
  unitPrice: number
  lineTotal: number
}

export interface Sale {
  id: string
  items: SaleItem[]
  subtotal: number
  reduction: number
  deliveryFee: number
  total: number
  paymentMethod: PaymentMethod
  status: SaleStatus
  withDelivery: boolean
  customerName?: string
  note?: string
  sellerId?: string
  sellerName?: string
  createdAt: string
  paidAt?: string
  paidById?: string
  paidByName?: string
  cancelledAt?: string
  cancelledById?: string
  cancelledByName?: string
}

export interface Delivery {
  id: string
  customerName: string
  customerPhone: string
  address: string
  city: string
  items: SaleItem[]
  deliveryFee: number
  total: number
  status: DeliveryStatus
  trackingCode: string
  carrierId?: string
  carrier?: string
  saleId?: string
  note?: string
  paymentConfirmedAt?: string
  paymentConfirmedById?: string
  paymentConfirmedByName?: string
  createdAt: string
  updatedAt: string
  deliveredAt?: string
  courierCost?: number
  extraFees?: number
  courierSettlementStatus?: 'non_réglé' | 'partiel' | 'réglé'
  courierSettledAt?: string
  courierSettledById?: string
  courierSettledByName?: string
}

export interface Livreur {
  id: string
  name: string
  birthDate: string
  residence: string
  contact1: string
  contact2: string
  idNumber: string
  licenseNumber: string
  idPhotoRecto?: string
  idPhotoVerso?: string
  licensePhotoRecto?: string
  licensePhotoVerso?: string
  activityStartDate: string
  emergencyContactName: string
  emergencyContactPhone: string
  note?: string
  active: boolean
  createdAt: string
  updatedAt: string
}

export interface StockMovement {
  id: string
  productId: string
  type: string
  quantity: number
  previousQuantity: number
  newQuantity: number
  note?: string
  relatedSaleId?: string
  relatedDeliveryId?: string
  createdAt: string
}

export interface AppData {
  products: Product[]
  sales: Sale[]
  deliveries: Delivery[]
  movements: StockMovement[]
  livreurs: Livreur[]
  version: number
}

export const CATEGORY_LABELS: Record<ProductCategory, string> = {
  soins: 'Soins',
  maquillage: 'Maquillage',
  parfum: 'Parfum',
  cheveux: 'Cheveux',
  corps: 'Corps',
  autre: 'Autre',
}

export const DELIVERY_STATUS_LABELS: Record<DeliveryStatus, string> = {
  en_préparation: 'En préparation',
  expédiée: 'Expédiée',
  en_transit: 'En transit',
  livrée: 'Livré et payé',
  non_livrée: 'Non livré',
  annulée: 'Annulée',
}

export const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  espèces: 'Espèces',
  mobile_money: 'Mobile Money',
  wave: 'Wave',
  carte: 'Carte',
  crédit: 'Crédit',
  payer_livraison: 'Payer à la livraison',
}

export const SALE_STATUS_LABELS: Record<SaleStatus, string> = {
  en_attente: 'En attente de paiement',
  payée: 'Payée',
  annulée: 'Annulée',
}

export function isCountedSale(sale: Pick<Sale, 'status'>) {
  return sale.status === 'payée'
}

export function isPendingSale(sale: Pick<Sale, 'status'>) {
  return sale.status === 'en_attente'
}

/** Articles amount of a sale (subtotal − reduction), never including the delivery fee. */
export function saleAmountFor(sale?: Pick<Sale, 'subtotal' | 'reduction'>): number | null {
  if (!sale) return null
  return Math.max(0, (Number(sale.subtotal) || 0) - (Number(sale.reduction) || 0))
}

export function saleStatusBadgeClass(status?: SaleStatus) {
  if (status === 'annulée') return 'badge-warn'
  if (status === 'en_attente') return 'badge-info'
  return 'badge-ok'
}
