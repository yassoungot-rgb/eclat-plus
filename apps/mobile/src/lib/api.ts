import type { AuthUserDto, LoginResponse, PaymentMethod } from '@eclat-plus/shared';
import Constants from 'expo-constants';

const fromEnv = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, '');
const fromExtra =
  (Constants.expoConfig?.extra?.apiUrl as string | undefined)?.replace(
    /\/$/,
    '',
  ) || undefined;

export const API_URL =
  fromEnv || fromExtra || 'http://localhost:3001/api/v1';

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
  createdAt: string;
  items: OrderItem[];
};

export type Product = {
  id: string;
  sku: string;
  name: string;
  quantityOnHand: number;
  quantityReserved: number;
  quantityAvailable: number;
  lowStockThreshold: number;
  isActive: boolean;
  isLowStock: boolean;
  isOutOfStock: boolean;
};

export type StockAlerts = {
  lowStock: Product[];
  outOfStock: Product[];
  counts: { lowStock: number; outOfStock: number };
};

export type DeliveryPayment = {
  id: string;
  deliveryId: string;
  amount: number;
  method: PaymentMethod | string;
  collectedAt: string;
  remittanceRequestedAt: string | null;
  remittedAt: string | null;
  notes: string | null;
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
  payments?: DeliveryPayment[];
};

export type CourierMission = {
  id: string;
  deliveryId: string;
  status: string;
  assignedAt: string;
  delivery: Delivery;
};

export type CourierCollections = {
  held: DeliveryPayment[];
  requested: DeliveryPayment[];
  remitted: DeliveryPayment[];
  heldAmount: number;
  requestedAmount: number;
  remittedAmount: number;
};

export type DashboardData = {
  period: { from: string; to: string };
  ca: { total: number; orderCount: number };
  encaissements: { total: number };
  remittances: { total: number };
  depenses: { total: number };
  resultat: { encaissementsMoinsDepenses: number };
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
};

export type FinancePayment = {
  id: string;
  amount: number;
  method: string;
  paidAt: string;
  order?: { number: string; total: number } | null;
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
};

export type ReportMeta = {
  kinds: Array<{ id: string; label: string; description: string }>;
  periods: Array<{ id: string; label: string }>;
};

export type ReportPayload = {
  type: string;
  label: string;
  period: { preset: string; from: string; to: string };
  generatedAt: string;
  data: Record<string, unknown>;
};
