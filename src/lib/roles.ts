export type UserRole = 'superadmin' | 'admin' | 'vendeur' | 'magasinier' | 'livreur'
export type AppRoute =
  | '/'
  | '/stock'
  | '/ventes'
  | '/livraisons'
  | '/livreurs'
  | '/rapports'
  | '/utilisateurs'

export const ROLE_LABELS: Record<UserRole, string> = {
  superadmin: 'Super Admin',
  admin: 'Admin / Gérant',
  vendeur: 'Caissière',
  magasinier: 'Magasinier',
  livreur: 'Livreur',
}

export const MODULE_LABELS: Record<AppRoute, string> = {
  '/': 'Tableau de bord',
  '/stock': 'Stock',
  '/ventes': 'Ventes',
  '/livraisons': 'Livraisons',
  '/livreurs': 'Livreurs',
  '/rapports': 'Rapports',
  '/utilisateurs': 'Utilisateurs',
}

export const ALL_MODULES = Object.keys(MODULE_LABELS) as AppRoute[]
export const ALL_ROLES = Object.keys(ROLE_LABELS) as UserRole[]

/** Preset access modes — one clear job per role. */
export interface RoleAccessMode {
  role: UserRole
  title: string
  summary: string
  home: AppRoute
  modules: AppRoute[]
  /** Modules that cannot be toggled off for this role. */
  required: AppRoute[]
  /** Modules this role must never receive. */
  forbidden: AppRoute[]
}

export const ROLE_ACCESS_MODES: Record<UserRole, RoleAccessMode> = {
  superadmin: {
    role: 'superadmin',
    title: 'Mode direction',
    summary: 'Accès total : boutique, annulation de ventes, utilisateurs et paramètres.',
    home: '/',
    modules: ['/', '/stock', '/ventes', '/livraisons', '/livreurs', '/rapports', '/utilisateurs'],
    required: ['/', '/stock', '/ventes', '/livraisons', '/livreurs', '/rapports', '/utilisateurs'],
    forbidden: [],
  },
  admin: {
    role: 'admin',
    title: 'Mode gérance',
    summary: 'Pilote stock, ventes, livraisons, livreurs, rapports et comptes (sauf Super Admin).',
    home: '/',
    modules: ['/', '/stock', '/ventes', '/livraisons', '/livreurs', '/rapports', '/utilisateurs'],
    required: ['/', '/utilisateurs'],
    forbidden: [],
  },
  vendeur: {
    role: 'vendeur',
    title: 'Mode caisse',
    summary: 'Vend, consulte le stock utile, suit les livraisons et voit les rapports de vente.',
    home: '/ventes',
    modules: ['/', '/stock', '/ventes', '/livraisons', '/rapports'],
    required: ['/', '/ventes'],
    forbidden: ['/livreurs', '/utilisateurs'],
  },
  magasinier: {
    role: 'magasinier',
    title: 'Mode magasin',
    summary: 'Gère uniquement le stock : entrées, sorties, seuils et mouvements.',
    home: '/stock',
    modules: ['/', '/stock'],
    required: ['/', '/stock'],
    forbidden: ['/ventes', '/livraisons', '/livreurs', '/rapports', '/utilisateurs'],
  },
  livreur: {
    role: 'livreur',
    title: 'Mode livraison',
    summary: 'Voit uniquement ses courses et met à jour le statut jusqu’à « livré et payé ».',
    home: '/livraisons',
    modules: ['/', '/livraisons'],
    required: ['/', '/livraisons'],
    forbidden: ['/stock', '/ventes', '/livreurs', '/rapports', '/utilisateurs'],
  },
}

export interface AuthUser {
  id: string
  name: string
  username: string
  role: UserRole
  livreurId?: string
}

export interface ManagedUser extends AuthUser {
  active: boolean
  createdAt: string
  updatedAt: string
}

export function canAccessWith(
  roleAccess: Record<string, string[]>,
  role: UserRole,
  path: string,
) {
  if (role === 'superadmin') return true
  const routes = roleAccess[role] || ROLE_ACCESS_MODES[role].modules
  if (role === 'admin' && path.startsWith('/utilisateurs')) return true
  if (path === '/') return routes.includes('/')
  return routes.some((r) => r !== '/' && (path === r || path.startsWith(`${r}/`)))
}

export function defaultRouteForWith(
  roleAccess: Record<string, string[]>,
  role: UserRole,
): AppRoute {
  if (role === 'superadmin') return ROLE_ACCESS_MODES.superadmin.home
  const mode = ROLE_ACCESS_MODES[role]
  const routes = roleAccess[role] || mode.modules
  if (routes.includes(mode.home)) return mode.home
  return (routes[0] as AppRoute) || mode.home
}

export function isModuleAllowedForRole(role: UserRole, route: AppRoute) {
  const mode = ROLE_ACCESS_MODES[role]
  if (mode.forbidden.includes(route)) return false
  return true
}

export function isModuleLockedForRole(role: UserRole, route: AppRoute) {
  if (role === 'superadmin') return true
  if (role === 'admin' && route === '/utilisateurs') return true
  return ROLE_ACCESS_MODES[role].required.includes(route)
}
