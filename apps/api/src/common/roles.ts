import type { RoleCode } from '@eclat-plus/shared';

/** Lecture catalogue / stocks */
export const CATALOG_READ_ROLES: RoleCode[] = [
  'SUPER_ADMIN',
  'ADMIN',
  'MANAGER',
  'STOCK_MANAGER',
  'SALES_AGENT',
];

/** CRUD catégories / marques / produits */
export const CATALOG_WRITE_ROLES: RoleCode[] = [
  'SUPER_ADMIN',
  'ADMIN',
  'MANAGER',
  'STOCK_MANAGER',
];

/** Historique mouvements + alertes */
export const STOCK_READ_ROLES: RoleCode[] = [
  'SUPER_ADMIN',
  'ADMIN',
  'MANAGER',
  'STOCK_MANAGER',
  'SALES_AGENT',
];

/** Entrées / sorties / ajustements (pas Manager selon seed) */
export const STOCK_WRITE_ROLES: RoleCode[] = [
  'SUPER_ADMIN',
  'ADMIN',
  'STOCK_MANAGER',
];

/** Lecture clients / commandes */
export const ORDERS_READ_ROLES: RoleCode[] = [
  'SUPER_ADMIN',
  'ADMIN',
  'MANAGER',
  'SALES_AGENT',
  'STOCK_MANAGER',
];

/** Création / modification commandes & clients */
export const ORDERS_WRITE_ROLES: RoleCode[] = [
  'SUPER_ADMIN',
  'ADMIN',
  'MANAGER',
  'SALES_AGENT',
];

/** Annulation commande */
export const ORDERS_CANCEL_ROLES: RoleCode[] = [
  'SUPER_ADMIN',
  'ADMIN',
  'MANAGER',
];

export const CUSTOMERS_READ_ROLES = ORDERS_READ_ROLES;
export const CUSTOMERS_WRITE_ROLES = ORDERS_WRITE_ROLES;
