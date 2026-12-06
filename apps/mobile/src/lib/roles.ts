/** Aligné sur GEST web `src/lib/roles.ts`. */

export type UserRole =
  | 'superadmin'
  | 'admin'
  | 'comptable'
  | 'vendeur'
  | 'magasinier'
  | 'livreur';

export type AppRoute =
  | '/'
  | '/stock'
  | '/ventes'
  | '/livraisons'
  | '/livreurs'
  | '/rapports'
  | '/utilisateurs'
  | '/finances'
  | '/fournisseurs'
  | '/achats'
  | '/depenses'
  | '/tresorerie';

export const ROLE_LABELS: Record<UserRole, string> = {
  superadmin: 'Super Admin',
  admin: 'Admin / Gérant',
  comptable: 'Comptable',
  vendeur: 'Caissière',
  magasinier: 'Magasinier',
  livreur: 'Livreur',
};

export const MODULE_LABELS: Record<AppRoute, string> = {
  '/': 'Tableau de bord',
  '/stock': 'Stock',
  '/ventes': 'Ventes',
  '/livraisons': 'Livraisons',
  '/livreurs': 'Livreurs',
  '/rapports': 'Rapports',
  '/utilisateurs': 'Utilisateurs',
  '/finances': 'Finances',
  '/fournisseurs': 'Fournisseurs',
  '/achats': 'Achats',
  '/depenses': 'Dépenses',
  '/tresorerie': 'Trésorerie',
};

const FINANCE_MODULES: AppRoute[] = [
  '/finances',
  '/fournisseurs',
  '/achats',
  '/depenses',
  '/tresorerie',
];

export const ROLE_DEFAULT_MODULES: Record<UserRole, AppRoute[]> = {
  superadmin: [
    '/',
    '/stock',
    '/ventes',
    '/livraisons',
    '/livreurs',
    '/rapports',
    ...FINANCE_MODULES,
    '/utilisateurs',
  ],
  admin: [
    '/',
    '/stock',
    '/ventes',
    '/livraisons',
    '/livreurs',
    '/rapports',
    ...FINANCE_MODULES,
    '/utilisateurs',
  ],
  comptable: ['/', '/rapports', ...FINANCE_MODULES],
  vendeur: ['/', '/stock', '/ventes', '/livraisons', '/rapports'],
  magasinier: ['/', '/stock'],
  livreur: ['/', '/livraisons'],
};

export function isUserRole(role: string): role is UserRole {
  return role in ROLE_LABELS;
}

export function canAccessWith(
  roleAccess: Record<string, string[]>,
  role: string,
  path: string,
): boolean {
  if (role === 'superadmin') return true;
  const typed = isUserRole(role) ? role : null;
  const routes =
    roleAccess[role] ||
    (typed ? ROLE_DEFAULT_MODULES[typed] : []);
  if (role === 'admin' && path.startsWith('/utilisateurs')) return true;
  if (path === '/') return routes.includes('/');
  return routes.some(
    (r) => r !== '/' && (path === r || path.startsWith(`${r}/`)),
  );
}

export function defaultRouteFor(
  roleAccess: Record<string, string[]>,
  role: string,
): AppRoute {
  if (role === 'livreur') return '/livraisons';
  if (role === 'magasinier') return '/stock';
  if (role === 'comptable') return '/finances';
  if (role === 'vendeur') return '/ventes';
  const routes =
    roleAccess[role] ||
    (isUserRole(role) ? ROLE_DEFAULT_MODULES[role] : ['/']);
  return (routes[0] as AppRoute) || '/';
}

export function roleLabel(role: string | undefined): string {
  if (!role) return '';
  return isUserRole(role) ? ROLE_LABELS[role] : role;
}
