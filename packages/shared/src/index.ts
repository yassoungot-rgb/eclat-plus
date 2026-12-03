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

export const PAYMENT_METHODS = [
  'CASH',
  'WAVE',
  'ORANGE_MONEY',
  'MTN_MONEY',
  'MOOV_MONEY',
  'BANK_TRANSFER',
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

/** CA dashboard = commandes payées / livrées uniquement */
export const CA_POLICY = 'PAID_OR_DELIVERED' as const;

/** V1 : acomptes interdits (tout-ou-rien) */
export const PARTIAL_PAYMENTS_ENABLED = false;

/** Formate un montant entier FCFA pour affichage */
export function formatFcfa(amount: number): string {
  const n = Number.isFinite(amount) ? Math.trunc(amount) : 0;
  return `${n.toLocaleString('fr-FR')} ${CURRENCY_LABEL}`;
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
