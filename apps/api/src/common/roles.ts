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

/** Board livraisons / affectation / suivi */
export const DELIVERIES_MANAGE_ROLES: RoleCode[] = [
  'SUPER_ADMIN',
  'ADMIN',
  'MANAGER',
  'SALES_AGENT',
];

/** Confirmation reversement livreur (pas self-service seul) */
export const DELIVERIES_REMIT_CONFIRM_ROLES: RoleCode[] = [
  'SUPER_ADMIN',
  'ADMIN',
  'MANAGER',
  'ACCOUNTANT',
];

/** Espace livreur (ses missions) */
export const DELIVERIES_RUN_ROLES: RoleCode[] = ['DELIVERY', 'SUPER_ADMIN'];

/** Rapport journalier livreurs */
export const DELIVERIES_REPORT_ROLES: RoleCode[] = [
  'SUPER_ADMIN',
  'ADMIN',
  'MANAGER',
  'ACCOUNTANT',
];

/** Lecture finances / dashboard / bilans */
export const FINANCE_READ_ROLES: RoleCode[] = [
  'SUPER_ADMIN',
  'ADMIN',
  'MANAGER',
  'ACCOUNTANT',
];

/** Écriture dépenses, encaissements, ouverture caisse */
export const FINANCE_WRITE_ROLES: RoleCode[] = [
  'SUPER_ADMIN',
  'ADMIN',
  'MANAGER',
  'ACCOUNTANT',
];

/** Clôture journalière verrouillante */
export const FINANCE_CLOSE_ROLES: RoleCode[] = [
  'SUPER_ADMIN',
  'ADMIN',
  'MANAGER',
  'ACCOUNTANT',
];

/** Dashboard principal (métriques + Recharts) */
export const DASHBOARD_READ_ROLES: RoleCode[] = [
  'SUPER_ADMIN',
  'ADMIN',
  'MANAGER',
  'ACCOUNTANT',
  'SALES_AGENT',
];

/** Rapports & exports PDF/Excel (Phase 7) */
export const REPORTS_READ_ROLES: RoleCode[] = [
  'SUPER_ADMIN',
  'ADMIN',
  'MANAGER',
  'ACCOUNTANT',
];

/** Lecture fournisseurs / historique achats / dettes */
export const SUPPLIERS_READ_ROLES: RoleCode[] = [
  'SUPER_ADMIN',
  'ADMIN',
  'MANAGER',
  'STOCK_MANAGER',
  'ACCOUNTANT',
];

/** CRUD fournisseurs */
export const SUPPLIERS_WRITE_ROLES: RoleCode[] = [
  'SUPER_ADMIN',
  'ADMIN',
  'MANAGER',
  'STOCK_MANAGER',
];

export const PURCHASES_READ_ROLES = SUPPLIERS_READ_ROLES;

/** Création / édition / commande / réception achats */
export const PURCHASES_WRITE_ROLES: RoleCode[] = [
  'SUPER_ADMIN',
  'ADMIN',
  'MANAGER',
  'STOCK_MANAGER',
];

/** Paiement fournisseur + lien dépense « achat marchandises » */
export const PURCHASES_PAY_ROLES: RoleCode[] = [
  'SUPER_ADMIN',
  'ADMIN',
  'MANAGER',
  'ACCOUNTANT',
];

/** Lecture utilisateurs */
export const USERS_READ_ROLES: RoleCode[] = [
  'SUPER_ADMIN',
  'ADMIN',
  'MANAGER',
];

/** Création / désactivation / assignation de rôles */
export const USERS_WRITE_ROLES: RoleCode[] = ['SUPER_ADMIN', 'ADMIN'];

/** Consultation journal d’audit */
export const AUDIT_READ_ROLES: RoleCode[] = ['SUPER_ADMIN', 'ADMIN'];
