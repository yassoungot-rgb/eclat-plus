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
