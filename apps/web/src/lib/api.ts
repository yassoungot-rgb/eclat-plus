import type { AuthUserDto, LoginResponse } from '@eclat-plus/shared';

const API_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '') ||
  'http://localhost:3001/api/v1';

const TOKEN_KEY = 'eclat_plus_token';
const USER_KEY = 'eclat_plus_user';

export function getApiUrl() {
  return API_URL;
}

export function getStoredToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function getStoredUser(): AuthUserDto | null {
  if (typeof window === 'undefined') return null;
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AuthUserDto;
  } catch {
    return null;
  }
}

export function persistSession(token: string, user: AuthUserDto) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export function hasAnyRole(user: AuthUserDto | null, roles: string[]): boolean {
  if (!user) return false;
  return roles.some((r) => user.roles.includes(r as AuthUserDto['roles'][number]));
}

export function canManageCatalog(user: AuthUserDto | null): boolean {
  return hasAnyRole(user, [
    'SUPER_ADMIN',
    'ADMIN',
    'MANAGER',
    'STOCK_MANAGER',
  ]);
}

export function canAdjustStock(user: AuthUserDto | null): boolean {
  return hasAnyRole(user, ['SUPER_ADMIN', 'ADMIN', 'STOCK_MANAGER']);
}

export function canReadCatalog(user: AuthUserDto | null): boolean {
  return hasAnyRole(user, [
    'SUPER_ADMIN',
    'ADMIN',
    'MANAGER',
    'STOCK_MANAGER',
    'SALES_AGENT',
  ]);
}

export function canReadOrders(user: AuthUserDto | null): boolean {
  return hasAnyRole(user, [
    'SUPER_ADMIN',
    'ADMIN',
    'MANAGER',
    'SALES_AGENT',
    'STOCK_MANAGER',
  ]);
}

export function canWriteOrders(user: AuthUserDto | null): boolean {
  return hasAnyRole(user, [
    'SUPER_ADMIN',
    'ADMIN',
    'MANAGER',
    'SALES_AGENT',
  ]);
}

export function canCancelOrders(user: AuthUserDto | null): boolean {
  return hasAnyRole(user, ['SUPER_ADMIN', 'ADMIN', 'MANAGER']);
}

export function canReadCustomers(user: AuthUserDto | null): boolean {
  return canReadOrders(user);
}

export function canWriteCustomers(user: AuthUserDto | null): boolean {
  return canWriteOrders(user);
}

export function canManageDeliveries(user: AuthUserDto | null): boolean {
  return hasAnyRole(user, [
    'SUPER_ADMIN',
    'ADMIN',
    'MANAGER',
    'SALES_AGENT',
  ]);
}

export function canConfirmRemittance(user: AuthUserDto | null): boolean {
  return hasAnyRole(user, [
    'SUPER_ADMIN',
    'ADMIN',
    'MANAGER',
    'ACCOUNTANT',
  ]);
}

export function canViewDeliveryReports(user: AuthUserDto | null): boolean {
  return hasAnyRole(user, [
    'SUPER_ADMIN',
    'ADMIN',
    'MANAGER',
    'ACCOUNTANT',
  ]);
}

export function isCourier(user: AuthUserDto | null): boolean {
  return hasAnyRole(user, ['DELIVERY']);
}

export function isCourierOnly(user: AuthUserDto | null): boolean {
  if (!user) return false;
  return (
    user.roles.includes('DELIVERY') &&
    !user.roles.some((r) =>
      ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'SALES_AGENT'].includes(r),
    )
  );
}

export function canReadFinance(user: AuthUserDto | null): boolean {
  return hasAnyRole(user, [
    'SUPER_ADMIN',
    'ADMIN',
    'MANAGER',
    'ACCOUNTANT',
  ]);
}

export function canWriteFinance(user: AuthUserDto | null): boolean {
  return canReadFinance(user);
}

export function canCloseDay(user: AuthUserDto | null): boolean {
  return canReadFinance(user);
}

export function canReadDashboard(user: AuthUserDto | null): boolean {
  return hasAnyRole(user, [
    'SUPER_ADMIN',
    'ADMIN',
    'MANAGER',
    'ACCOUNTANT',
    'SALES_AGENT',
  ]);
}

/** Rapports Phase 7 — Admin / Gérant / Comptable / Super Admin */
export function canReadReports(user: AuthUserDto | null): boolean {
  return hasAnyRole(user, [
    'SUPER_ADMIN',
    'ADMIN',
    'MANAGER',
    'ACCOUNTANT',
  ]);
}

/** Fournisseurs / achats — lecture Admin / Gérant / Stock / Comptable */
export function canReadSuppliers(user: AuthUserDto | null): boolean {
  return hasAnyRole(user, [
    'SUPER_ADMIN',
    'ADMIN',
    'MANAGER',
    'STOCK_MANAGER',
    'ACCOUNTANT',
  ]);
}

export function canWriteSuppliers(user: AuthUserDto | null): boolean {
  return hasAnyRole(user, [
    'SUPER_ADMIN',
    'ADMIN',
    'MANAGER',
    'STOCK_MANAGER',
  ]);
}

export function canReadPurchases(user: AuthUserDto | null): boolean {
  return canReadSuppliers(user);
}

export function canWritePurchases(user: AuthUserDto | null): boolean {
  return canWriteSuppliers(user);
}

/** Paiement fournisseur + lien dépense */
export function canPayPurchases(user: AuthUserDto | null): boolean {
  return hasAnyRole(user, [
    'SUPER_ADMIN',
    'ADMIN',
    'MANAGER',
    'ACCOUNTANT',
  ]);
}

/** Lecture utilisateurs (Admin / Gérant / Super Admin) */
export function canReadUsers(user: AuthUserDto | null): boolean {
  return hasAnyRole(user, ['SUPER_ADMIN', 'ADMIN', 'MANAGER']);
}

/** Création / désactivation / rôles */
export function canManageUsers(user: AuthUserDto | null): boolean {
  return hasAnyRole(user, ['SUPER_ADMIN', 'ADMIN']);
}

/** Journal d’audit */
export function canReadAudit(user: AuthUserDto | null): boolean {
  return hasAnyRole(user, ['SUPER_ADMIN', 'ADMIN']);
}

async function throwApiError(res: Response): Promise<never> {
  const body = (await res.json().catch(() => null)) as {
    message?: string | string[];
  } | null;
  const message = Array.isArray(body?.message)
    ? body.message.join(', ')
    : body?.message || `Erreur HTTP ${res.status}`;
  throw new Error(message);
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { token?: string | null } = {},
): Promise<T> {
  const { token, headers, ...rest } = options;
  const res = await fetch(`${API_URL}${path}`, {
    ...rest,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
  });
  if (!res.ok) await throwApiError(res);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export async function loginRequest(
  username: string,
  password: string,
): Promise<LoginResponse> {
  return apiFetch<LoginResponse>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
}

export async function fetchMe(token: string): Promise<AuthUserDto> {
  return apiFetch<AuthUserDto>('/auth/me', { token });
}

export async function logoutRequest(token: string): Promise<void> {
  await fetch(`${API_URL}/auth/logout`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  }).catch(() => undefined);
}

export type Category = {
  id: string;
  name: string;
  slug: string;
  _count?: { products: number };
};

export type Brand = {
  id: string;
  name: string;
  _count?: { products: number };
};

export type Product = {
  id: string;
  sku: string;
  name: string;
  description: string | null;
  unit: string;
  salePrice: number;
  costPrice: number;
  quantityOnHand: number;
  quantityReserved: number;
  quantityAvailable: number;
  lowStockThreshold: number;
  isActive: boolean;
  isLowStock: boolean;
  isOutOfStock: boolean;
  categoryId: string | null;
  brandId: string | null;
  category?: { id: string; name: string; slug: string } | null;
  brand?: { id: string; name: string } | null;
};

export type StockMovement = {
  id: string;
  productId: string;
  type: string;
  quantity: number;
  previousOnHand: number;
  newOnHand: number;
  note: string | null;
  createdAt: string;
  product?: { id: string; sku: string; name: string };
  createdBy?: { id: string; name: string; username: string } | null;
};

export type StockAlerts = {
  lowStock: Product[];
  outOfStock: Product[];
  counts: { lowStock: number; outOfStock: number };
};

export type Customer = {
  id: string;
  name: string;
  phone: string | null;
  phone2: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  notes: string | null;
  _count?: { orders: number };
};

export type OrderItem = {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  quantity: number;
  unitPrice: number;
  discount: number;
  lineTotal: number;
};

export type Order = {
  id: string;
  number: string;
  source: string;
  status: string;
  paymentStatus: string;
  customerId: string | null;
  customerName: string | null;
  customerPhone: string | null;
  subtotal: number;
  discountAmount: number;
  deliveryFee: number;
  total: number;
  notes: string | null;
  requiresDelivery: boolean;
  deliveryAddress: string | null;
  deliveryCity: string | null;
  deliveryDistrict: string | null;
  tiktokLiveId: string | null;
  confirmedAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  createdAt: string;
  items: OrderItem[];
  customer?: Customer | null;
};

export type CourierUser = {
  id: string;
  name: string;
  username: string;
  phone: string | null;
};

export type DeliveryPayment = {
  id: string;
  deliveryId: string;
  amount: number;
  method: string;
  collectedAt: string;
  remittanceRequestedAt: string | null;
  remittedAt: string | null;
  notes: string | null;
  collectedBy?: { id: string; name: string; username: string };
};

export type Delivery = {
  id: string;
  orderId: string;
  trackingCode: string;
  status: string;
  address: string;
  city: string;
  recipientName: string;
  recipientPhone: string;
  deliveryFee: number;
  notes: string | null;
  deliveredAt: string | null;
  failedAt: string | null;
  returnedAt: string | null;
  createdAt: string;
  order?: Order;
  assignments?: Array<{
    id: string;
    courierUserId: string;
    status: string;
    assignedAt: string;
    courier?: CourierUser;
  }>;
  payments?: DeliveryPayment[];
};

export type CourierMission = {
  id: string;
  deliveryId: string;
  status: string;
  assignedAt: string;
  delivery: Delivery;
};

export type DailyCourierReport = {
  courier: CourierUser;
  date: string;
  assigned: number;
  succeeded: number;
  failed: number;
  sales: number;
  collected: number;
  deliveryFees: number;
  remitted: number;
  remainingToRemit: number;
};

export type ExpenseCategory = {
  id: string;
  name: string;
  isActive: boolean;
};

export type Expense = {
  id: string;
  categoryId: string;
  amount: number;
  method: string;
  description: string;
  receiptUrl: string | null;
  spentAt: string;
  category?: ExpenseCategory;
  createdBy?: { id: string; name: string; username: string };
};

export type FinancePayment = {
  id: string;
  orderId: string | null;
  kind: string;
  method: string;
  amount: number;
  status: string;
  paidAt: string;
  reference: string | null;
  notes: string | null;
  order?: {
    id: string;
    number: string;
    total: number;
    status: string;
    paymentStatus: string;
    source: string;
  } | null;
  recordedBy?: { id: string; name: string; username: string };
};

export type CashStatus = {
  register: { id: string; name: string };
  businessDate: string;
  locked: boolean;
  closingStatus: string | null;
  A_openingBalance: number;
  B_directReceipts: number;
  C_remittances: number;
  D_expenses: number;
  E_expectedBalance: number;
  sales: {
    total: number;
    bySource: Record<string, number>;
    margin: number;
    orderCount: number;
  };
  encaissements: {
    saleReceipts: number;
    remittances: number;
    note: string;
  };
  unpaidOpenCount: number;
};

export type DailyClosing = {
  id: string;
  businessDate: string;
  status: string;
  openingBalance: number;
  directReceipts: number;
  remittances: number;
  expensesTotal: number;
  expectedBalance: number;
  countedBalance: number | null;
  variance: number | null;
  notes: string | null;
  closedAt: string | null;
  breakdownJson?: unknown;
  closedBy?: { id: string; name: string; username: string } | null;
};

export type DashboardData = {
  period: { from: string; to: string };
  ca: {
    total: number;
    bySource: Record<string, number>;
    orderCount: number;
  };
  encaissements: { total: number; byMethod: Record<string, number> };
  remittances: { total: number; doublesCa: boolean };
  depenses: { total: number };
  resultat: {
    encaissementsMoinsDepenses: number;
    caMoinsDepenses: number;
  };
  caisse: {
    businessDate: string;
    expectedBalance: number;
    locked: boolean;
    A: number;
    B: number;
    C: number;
    D: number;
    E: number;
  };
  commandes: { byStatus: Record<string, number>; unpaidOpen: number };
  livraisons: { active: number };
  stocks: { lowStock: number; outOfStock: number };
  series: Array<{
    date: string;
    ca: number;
    encaissements: number;
    remittances: number;
    depenses: number;
  }>;
  distinctions: Record<string, string>;
};

export type ReportMeta = {
  kinds: Array<{ id: string; label: string; description: string }>;
  periods: Array<{ id: string; label: string }>;
  formats: string[];
  roles: string[];
};

export type ReportPayload = {
  type: string;
  label: string;
  description: string;
  period: { preset: string; from: string; to: string };
  generatedAt: string;
  currency: string;
  data: Record<string, unknown>;
  distinctions?: Record<string, string>;
};

export type Supplier = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
  isActive: boolean;
  debtTotal?: number;
  _count?: { purchases: number; products: number };
};

export type PurchaseItem = {
  id: string;
  productId: string;
  quantity: number;
  unitCost: number;
  lineTotal: number;
  product?: {
    id: string;
    sku: string;
    name: string;
    quantityOnHand?: number;
    costPrice?: number;
  };
};

export type Purchase = {
  id: string;
  number: string;
  supplierId: string;
  status: string;
  totalCost: number;
  amountPaid: number;
  amountDue: number;
  notes: string | null;
  orderedAt: string | null;
  receivedAt: string | null;
  createdAt: string;
  supplier?: { id: string; name: string; phone?: string | null };
  items?: PurchaseItem[];
  expenses?: Array<{
    id: string;
    amount: number;
    method: string;
    description: string;
    spentAt: string;
    category?: ExpenseCategory;
  }>;
  stockMovements?: Array<{
    id: string;
    productId: string;
    type: string;
    quantity: number;
    previousOnHand: number;
    newOnHand: number;
  }>;
  createdBy?: { id: string; name: string; username: string };
  _count?: { expenses: number; stockMovements: number };
};

export type PurchaseDebts = {
  totals: {
    amountDue: number;
    amountPaid: number;
    totalCost: number;
    purchaseCount: number;
  };
  bySupplier: Array<{
    supplier: { id: string; name: string; phone: string | null };
    totalCost: number;
    amountPaid: number;
    amountDue: number;
    purchaseCount: number;
  }>;
  purchases: Purchase[];
};

/** Télécharge un export PDF/Excel réel (blob) depuis l’API. */
export async function downloadReportExport(params: {
  token: string;
  type: string;
  period: string;
  dateFrom: string;
  dateTo: string;
  format: 'pdf' | 'xlsx';
}): Promise<void> {
  const q = new URLSearchParams({
    type: params.type,
    period: params.period,
    dateFrom: params.dateFrom,
    dateTo: params.dateTo,
    format: params.format,
  });
  const res = await fetch(`${API_URL}/reports/export?${q}`, {
    headers: { Authorization: `Bearer ${params.token}` },
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as {
      message?: string | string[];
    } | null;
    const message = Array.isArray(body?.message)
      ? body.message.join(', ')
      : body?.message || `Erreur HTTP ${res.status}`;
    throw new Error(message);
  }
  const blob = await res.blob();
  if (!blob.size) throw new Error('Fichier d’export vide');
  const disposition = res.headers.get('Content-Disposition') || '';
  const match = /filename="([^"]+)"/.exec(disposition);
  const filename =
    match?.[1] ||
    `eclat-plus-${params.type}.${params.format === 'pdf' ? 'pdf' : 'xlsx'}`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
