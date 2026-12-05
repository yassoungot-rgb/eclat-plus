import Constants from 'expo-constants';
import { sessionGet, sessionSet } from './session-store';

const API_URL_KEY = 'eclat_plus_api_url';

const fromEnv = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, '');
const fromExtra =
  (Constants.expoConfig?.extra?.apiUrl as string | undefined)?.replace(
    /\/$/,
    '',
  ) || undefined;

/** Live GEST API — préfixe /api inclus. */
export const DEFAULT_API_URL =
  fromEnv || fromExtra || 'https://eclat-plus.apps.grok.bot/api';

let runtimeApiUrl = DEFAULT_API_URL;
let apiUrlReady: Promise<void> | null = null;

export function getApiUrl() {
  return runtimeApiUrl;
}

export const API_URL = DEFAULT_API_URL;

export function normalizeApiUrl(input: string): string {
  let next = input.trim().replace(/\/$/, '');
  if (/^https?:\/\/[^/]+$/i.test(next)) next = `${next}/api`;
  return next;
}

export async function initApiUrl(): Promise<string> {
  if (!apiUrlReady) {
    apiUrlReady = (async () => {
      const stored = await sessionGet(API_URL_KEY);
      runtimeApiUrl = stored?.trim()
        ? normalizeApiUrl(stored)
        : DEFAULT_API_URL;
    })();
  }
  await apiUrlReady;
  return runtimeApiUrl;
}

export async function setApiUrl(url: string): Promise<string> {
  const next = normalizeApiUrl(url);
  if (!/^https?:\/\//i.test(next)) {
    throw new Error(
      'URL API invalide (ex. https://eclat-plus.apps.grok.bot/api)',
    );
  }
  runtimeApiUrl = next;
  await sessionSet(API_URL_KEY, next);
  return next;
}

async function throwApiError(res: Response): Promise<never> {
  const body = (await res.json().catch(() => null)) as {
    error?: string;
    message?: string | string[];
  } | null;
  const message = Array.isArray(body?.message)
    ? body.message.join(', ')
    : body?.error || body?.message || `Erreur HTTP ${res.status}`;
  throw new Error(message);
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { token?: string | null } = {},
): Promise<T> {
  await initApiUrl();
  const { token, headers, ...rest } = options;
  const base = getApiUrl();
  const urlPath = path.startsWith('/') ? path : `/${path}`;
  let res: Response;
  try {
    res = await fetch(`${base}${urlPath}`, {
      ...rest,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
    });
  } catch {
    throw new Error(
      `Impossible de joindre l’API (${base}). Vérifiez le réseau / l’URL.`,
    );
  }
  if (!res.ok) await throwApiError(res);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export async function healthCheck(): Promise<{ ok: boolean; service?: string }> {
  return apiFetch('/health');
}

/* ——— Auth ——— */

export type GestUser = {
  id: string;
  name: string;
  username: string;
  role: string;
  livreurId?: string | null;
};

export type ManagedUser = GestUser & {
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
};

export type LoginResponse = { token: string; user: GestUser };
export type MeResponse = {
  user: GestUser;
  roleAccess: Record<string, string[]>;
};

export async function loginRequest(
  username: string,
  password: string,
): Promise<LoginResponse> {
  return apiFetch('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
}

export async function fetchMe(token: string): Promise<MeResponse> {
  return apiFetch('/auth/me', { token });
}

export async function logoutRequest(token: string): Promise<void> {
  await initApiUrl();
  await fetch(`${getApiUrl()}/auth/logout`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  }).catch(() => undefined);
}

export async function registerRequest(input: {
  name: string;
  username: string;
  password: string;
  role: string;
}): Promise<{ pending?: boolean; message?: string }> {
  return apiFetch('/auth/register', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function forgotPasswordRequest(input: {
  username: string;
  password: string;
  confirmPassword: string;
}): Promise<{ pending?: boolean; message?: string }> {
  return apiFetch('/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

/* ——— Domain ——— */

export type SaleItem = {
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
};

export type Sale = {
  id: string;
  items: SaleItem[];
  subtotal: number;
  reduction: number;
  deliveryFee: number;
  total: number;
  paymentMethod: string;
  status: string;
  withDelivery: boolean;
  customerName?: string;
  note?: string;
  sellerId?: string;
  sellerName?: string;
  createdAt: string;
  paidAt?: string;
  cancelledAt?: string;
};

export type Product = {
  id: string;
  name: string;
  brand?: string;
  category?: string;
  sku: string;
  price: number;
  cost?: number;
  quantity: number;
  lowStockThreshold: number;
  unit?: string;
};

export type Delivery = {
  id: string;
  customerName: string;
  customerPhone: string;
  address: string;
  city: string;
  items: SaleItem[];
  deliveryFee: number;
  total: number;
  status: string;
  trackingCode: string;
  carrierId?: string;
  carrier?: string;
  saleId?: string;
  note?: string;
  paymentConfirmedAt?: string;
  createdAt: string;
  updatedAt?: string;
  deliveredAt?: string;
  courierCost?: number;
  extraFees?: number;
  courierSettlementStatus?: string;
};

export type Livreur = {
  id: string;
  name: string;
  contact1?: string;
  contact2?: string;
  active: boolean;
  residence?: string;
  note?: string;
};

export type Movement = {
  id: string;
  productId: string;
  type: string;
  quantity: number;
  previousQuantity: number;
  newQuantity: number;
  note?: string;
  createdAt: string;
};

export type FinanceDashboard = {
  period: { from: string; to: string };
  revenue: number;
  purchases: number;
  expenses: number;
  collections: number;
  deliveryFeesBilled: number;
  deliveryCosts: number;
  deliveryMargin: number;
  supplierDebt: number;
  treasuryBalance: number;
  cogs: number;
  grossMargin: number;
  estimatedResult: number;
  salesCount: number;
  unitsSold: number;
  supplierPaid: number;
  revenueByMethod: Record<string, number>;
  expensesByCategory: Array<{ name: string; total: number }>;
};

export type Supplier = {
  id: string;
  code: string;
  name: string;
  contactName?: string;
  phone?: string;
  whatsapp?: string;
  email?: string;
  address?: string;
  city?: string;
  country?: string;
  note?: string;
  active: boolean;
  stats?: {
    purchasesTotal?: number;
    paidTotal?: number;
    balanceDue?: number;
  };
};

export type Purchase = {
  id: string;
  supplierId: string;
  supplierName?: string;
  purchaseDate: string;
  invoiceRef?: string;
  total: number;
  amountPaid: number;
  balanceDue: number;
  paymentStatus: string;
  status: string;
  paymentTerms?: string;
  note?: string;
};

export type Expense = {
  id: string;
  label: string;
  beneficiary?: string;
  categoryName?: string;
  categoryId?: string;
  amount: number;
  method?: string;
  expenseDate: string;
  status: string;
};

export type ExpenseCategory = {
  id: string;
  name: string;
  kind: string;
  active?: boolean;
};

export type TreasuryAccount = {
  id: string;
  code: string;
  name: string;
  kind: string;
  balance: number;
  openingBalance?: number;
  active?: boolean;
};

export type TreasuryTx = {
  id: string;
  accountId: string;
  txDate: string;
  direction: string;
  amount: number;
  method?: string;
  category?: string;
  note?: string;
  createdAt: string;
};

export type PasswordReset = {
  id: string;
  userId: string;
  username: string;
  status: string;
  createdAt: string;
};

export type StockAlerts = {
  lowStock: Product[];
  outOfStock: Product[];
  counts: { lowStock: number; outOfStock: number };
};

export const PAYMENT_METHODS = [
  'espèces',
  'wave',
  'orange money',
  'mtn money',
  'moov money',
  'virement',
  'autres',
] as const;

export function buildStockAlerts(products: Product[]): StockAlerts {
  const outOfStock = products.filter((p) => Number(p.quantity) <= 0);
  const lowStock = products.filter((p) => {
    const q = Number(p.quantity);
    const thr = Number(p.lowStockThreshold) || 0;
    return q > 0 && thr > 0 && q <= thr;
  });
  return {
    outOfStock,
    lowStock,
    counts: { outOfStock: outOfStock.length, lowStock: lowStock.length },
  };
}

export function isCountedSale(s: Sale): boolean {
  return s.status === 'payée';
}

export function isPendingSale(s: Sale): boolean {
  return s.status === 'en_attente';
}

export function isSameDay(iso: string, day = new Date()): boolean {
  return iso.slice(0, 10) === day.toISOString().slice(0, 10);
}
