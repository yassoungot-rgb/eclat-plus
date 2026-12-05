/** Types, enums et helpers partagés ECLAT-PLUS (zéro logique UI). */

export const BRAND_NAME = 'ECLAT-PLUS' as const;
export const CURRENCY_CODE = 'XOF' as const;
export const CURRENCY_LABEL = 'FCFA' as const;

/** Rôles validés Phase 1 / Phase 2 */
export const ROLE_CODES = [
  'SUPER_ADMIN',
  'ADMIN',
  'MANAGER',
  'SALES_AGENT',
  'STOCK_MANAGER',
  'DELIVERY',
  'ACCOUNTANT',
] as const;

export type RoleCode = (typeof ROLE_CODES)[number];

export const ORDER_SOURCES = ['PHONE', 'TIKTOK_LIVE', 'IN_STORE'] as const;
export type OrderSource = (typeof ORDER_SOURCES)[number];

export const ORDER_STATUSES = [
  'NEW',
  'PENDING_CONFIRMATION',
  'CONFIRMED',
  'PREPARING',
  'READY_FOR_DELIVERY',
  'ASSIGNED',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'DELIVERY_FAILED',
  'RETURNED_TO_STORE',
  'CANCELLED',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** Statuts modifiables (contenu) avant livraison avancée */
export const ORDER_EDITABLE_STATUSES: OrderStatus[] = [
  'NEW',
  'PENDING_CONFIRMATION',
];

/** Transitions Phase 4 (sans affectation livreur) — conservé pour UI commande */
export const ORDER_PHASE4_TRANSITIONS: Partial<
  Record<OrderStatus, OrderStatus[]>
> = {
  NEW: ['PENDING_CONFIRMATION', 'CONFIRMED', 'CANCELLED'],
  PENDING_CONFIRMATION: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['PREPARING', 'CANCELLED'],
  PREPARING: ['READY_FOR_DELIVERY', 'CANCELLED'],
  READY_FOR_DELIVERY: ['CANCELLED'],
};

/**
 * Pipeline livraison Phase 5 (statut Delivery + Order synchronisés).
 * Affectation gérée via POST /deliveries/assign (READY → ASSIGNED).
 */
export const DELIVERY_STATUS_TRANSITIONS: Partial<
  Record<OrderStatus, OrderStatus[]>
> = {
  READY_FOR_DELIVERY: ['ASSIGNED', 'CANCELLED'],
  ASSIGNED: ['OUT_FOR_DELIVERY', 'READY_FOR_DELIVERY', 'CANCELLED'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'DELIVERY_FAILED', 'CANCELLED'],
  DELIVERY_FAILED: ['RETURNED_TO_STORE', 'OUT_FOR_DELIVERY', 'CANCELLED'],
  RETURNED_TO_STORE: ['CANCELLED'],
  DELIVERED: [],
  CANCELLED: [],
};

export const ASSIGNMENT_STATUSES = [
  'ASSIGNED',
  'ACCEPTED',
  'IN_PROGRESS',
  'COMPLETED',
  'FAILED',
  'CANCELLED',
  'REASSIGNED',
] as const;
export type AssignmentStatus = (typeof ASSIGNMENT_STATUSES)[number];

export const PAYMENT_STATUSES = [
  'UNPAID',
  'PARTIAL',
  'PAID',
  'REFUNDED',
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

/** V1 tout-ou-rien : seuls unpaid / paid exposés */
export const PAYMENT_STATUSES_V1 = ['UNPAID', 'PAID'] as const;

export const PAYMENT_METHODS = [
  'CASH',
  'WAVE',
  'ORANGE_MONEY',
  'MTN_MONEY',
  'MOOV_MONEY',
  'BANK_TRANSFER',
  'OTHER',
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

/** Labels FR moyens de paiement CI */
export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  CASH: 'Espèces',
  WAVE: 'Wave',
  ORANGE_MONEY: 'Orange Money',
  MTN_MONEY: 'MTN Money',
  MOOV_MONEY: 'Moov Money',
  BANK_TRANSFER: 'Virement',
  OTHER: 'Autre',
};

export const PAYMENT_KINDS = [
  'SALE_RECEIPT',
  'DELIVERY_COLLECT',
  'COURIER_REMITTANCE',
  'OTHER',
] as const;
export type PaymentKind = (typeof PAYMENT_KINDS)[number];

export const CASH_TX_TYPES = [
  'OPENING',
  'IN',
  'OUT',
  'REMITTANCE',
  'CLOSING_ADJUST',
] as const;
export type CashTxType = (typeof CASH_TX_TYPES)[number];

export const CLOSING_STATUSES = ['DRAFT', 'CLOSED'] as const;
export type ClosingStatus = (typeof CLOSING_STATUSES)[number];

/** Statuts commande d’achat fournisseur */
export const PURCHASE_STATUSES = [
  'DRAFT',
  'ORDERED',
  'RECEIVED',
  'CANCELLED',
] as const;
export type PurchaseStatus = (typeof PURCHASE_STATUSES)[number];

export const PURCHASE_STATUS_LABELS: Record<PurchaseStatus, string> = {
  DRAFT: 'Brouillon',
  ORDERED: 'Commandée',
  RECEIVED: 'Reçue',
  CANCELLED: 'Annulée',
};

/** Transitions achat : brouillon → commandée → reçue ; annulation avant réception */
export const PURCHASE_TRANSITIONS: Partial<
  Record<PurchaseStatus, PurchaseStatus[]>
> = {
  DRAFT: ['ORDERED', 'RECEIVED', 'CANCELLED'],
  ORDERED: ['RECEIVED', 'CANCELLED'],
  RECEIVED: [],
  CANCELLED: [],
};

/** Catégories de dépenses seed V1 (noms FR) */
export const EXPENSE_CATEGORY_NAMES = [
  'Achats',
  'Transport',
  'Livraison',
  'Salaires',
  'Loyer',
  'Électricité',
  'Eau',
  'Communication',
  'Autres',
] as const;

/** Aligné sur Prisma `StockMovementType` */
export const STOCK_MOVEMENT_TYPES = [
  'IN',
  'OUT',
  'RESERVE',
  'RELEASE',
  'RETURN',
  'ADJUSTMENT',
  'INVENTORY',
] as const;
export type StockMovementType = (typeof STOCK_MOVEMENT_TYPES)[number];

/**
 * Mouvements manuels Phase 3.
 * DAMAGED / EXPIRED ne sont pas des enums Prisma : API les mappe en OUT + motif.
 */
export const MANUAL_STOCK_INPUT_TYPES = [
  'IN',
  'OUT',
  'ADJUSTMENT',
  'DAMAGED',
  'EXPIRED',
] as const;
export type ManualStockInputType = (typeof MANUAL_STOCK_INPUT_TYPES)[number];

/** CA dashboard = commandes payées / livrées uniquement */
export const CA_POLICY = 'PAID_OR_DELIVERED' as const;

/** V1 : acomptes interdits (tout-ou-rien) */
export const PARTIAL_PAYMENTS_ENABLED = false;

/** Formate un montant entier FCFA pour affichage */
export function formatFcfa(amount: number): string {
  const n = Number.isFinite(amount) ? Math.trunc(amount) : 0;
  return `${n.toLocaleString('fr-FR')} ${CURRENCY_LABEL}`;
}

/** Stock disponible = onHand − reserved (jamais négatif si règles respectées) */
export function quantityAvailable(
  quantityOnHand: number,
  quantityReserved: number,
): number {
  return quantityOnHand - quantityReserved;
}

export function isLowStock(product: {
  quantityOnHand: number;
  quantityReserved: number;
  lowStockThreshold: number;
}): boolean {
  return (
    quantityAvailable(product.quantityOnHand, product.quantityReserved) <=
    product.lowStockThreshold
  );
}

export function isOutOfStock(product: {
  quantityOnHand: number;
  quantityReserved: number;
}): boolean {
  return quantityAvailable(product.quantityOnHand, product.quantityReserved) <= 0;
}

/** Préfixes téléphoniques Côte d'Ivoire (sans +225) */
export const CI_PHONE_PREFIXES = ['01', '05', '07'] as const;

export function isCiPhone(phone: string): boolean {
  const digits = phone.replace(/\D/g, '');
  const local = digits.startsWith('225') ? digits.slice(3) : digits;
  return (
    local.length === 10 &&
    CI_PHONE_PREFIXES.some((p) => local.startsWith(p))
  );
}

export function slugify(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export type LoginRequest = {
  username: string;
  password: string;
};

export type AuthUserDto = {
  id: string;
  name: string;
  username: string;
  email: string | null;
  roles: RoleCode[];
  permissions: string[];
};

export type LoginResponse = {
  accessToken: string;
  user: AuthUserDto;
};

export type ProductStockDto = {
  quantityOnHand: number;
  quantityReserved: number;
  quantityAvailable: number;
  lowStockThreshold: number;
  isLowStock: boolean;
  isOutOfStock: boolean;
};
